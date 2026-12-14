/**
 * 人工判断结果：写在各包 package.json 的 `turboDiscover` 字段里。
 *
 *   "turboDiscover": {
 *     "scripts": {
 *       "typegen": { "category": "side-effect", "reason": "写入 src/generated/" },
 *       "export": { "category": "build", "outputs": ["out/**"] }
 *     },
 *     "tools": { "my-generator": "check" }
 *   }
 *
 * `scripts` 只作用于本包的脚本；`tools` 告诉发现程序某个不认识的工具属于哪一类，
 * 写在根目录 package.json 里时作用于所有包，写在子包里时只作用于该包。
 * 值可以只写类别，也可以写成对象带上 `reason`：为什么这样判断，review 时看得到，报告的依据里也会带上。
 */

import type { Classification } from './types.ts'

import { UsageError } from '../../index.ts'

/** 使用者自己能修的错（配置写错、没装 turbo、turbo 本身报错）：内核原样输出，退出码 2 */
export class DiscoverError extends UsageError {
  override name = 'DiscoverError'
}

const SIMPLE_VALUES = ['check', 'persistent', 'side-effect', 'ignore'] as const

type SimpleCategory = (typeof SIMPLE_VALUES)[number]

/** 人工判断的取值；`build` 必须写成对象并给出 outputs，其他类别写成对象是为了带上 reason */
export type Override =
  | SimpleCategory
  | { category: 'build'; outputs: string[]; reason?: string }
  | { category: SimpleCategory; reason?: string }

export interface Settings {
  scripts: Record<string, Override>
  tools: Record<string, Override>
}

export const SETTINGS_KEY = 'turboDiscover'

export const OVERRIDE_HELP =
  '可选值：check（只检查，不产出文件）、persistent（一直运行）、side-effect（改源码或有副作用）、' +
  'ignore（不归 turbo 管）、{ "category": "build", "outputs": ["dist/**"] }（产出文件）。' +
  '要写明原因时写成对象：{ "category": "side-effect", "reason": "写入 src/generated/" }'

function settingsError(message: string): DiscoverError {
  return new DiscoverError(message, { code: 'TURBO_DISCOVER_SETTINGS' })
}

/** 读取并校验一个 package.json 里的设置；写错时报错，第一行说明怎么改 */
export function readSettings(packageJson: Record<string, unknown>, file: string): Settings {
  const raw = packageJson[SETTINGS_KEY]
  if (raw === undefined) return { scripts: {}, tools: {} }
  if (!isRecord(raw))
    throw settingsError(`${file} 的 ${SETTINGS_KEY} 要写成对象。\n${OVERRIDE_HELP}`)
  const unknownKeys = Object.keys(raw).filter((key) => key !== 'scripts' && key !== 'tools')
  if (unknownKeys.length > 0) {
    throw settingsError(
      `${file} 的 ${SETTINGS_KEY} 只能写 scripts 和 tools，去掉 ${unknownKeys.join('、')}。`,
    )
  }
  return {
    scripts: readOverrides(raw.scripts, `${file} 的 ${SETTINGS_KEY}.scripts`),
    tools: readOverrides(raw.tools, `${file} 的 ${SETTINGS_KEY}.tools`),
  }
}

function readOverrides(raw: unknown, where: string): Record<string, Override> {
  if (raw === undefined) return {}
  if (!isRecord(raw))
    throw settingsError(`${where} 要写成对象，键是名字，值是类别。\n${OVERRIDE_HELP}`)
  const overrides: Record<string, Override> = {}
  for (const [name, value] of Object.entries(raw)) {
    overrides[name] = readOverride(value, `${where}.${name}`)
  }
  return overrides
}

function readOverride(value: unknown, where: string): Override {
  const simple = SIMPLE_VALUES.find((candidate) => candidate === value)
  if (simple) return simple
  if (value === 'build') throw buildNeedsOutputs(where)
  if (!isRecord(value)) throw invalidValue(value, where)

  const { category, outputs, reason, ...rest } = value
  const extraKeys = Object.keys(rest)
  if (extraKeys.length > 0) {
    throw settingsError(
      `${where} 只能写 category、outputs 和 reason，去掉 ${extraKeys.join('、')}。`,
    )
  }
  if (reason !== undefined && (typeof reason !== 'string' || reason.trim() === '')) {
    throw settingsError(`${where} 的 reason 要写成一句话，说明为什么这样判断；不想写就去掉它。`)
  }
  const withReason = reason === undefined ? {} : { reason }

  if (category === 'build') {
    const isValid =
      Array.isArray(outputs) &&
      outputs.length > 0 &&
      outputs.every((output) => typeof output === 'string' && output.length > 0)
    if (!isValid)
      throw settingsError(`${where} 的 outputs 要写成非空的 glob 数组，如 ["dist/**"]。`)
    return { category, outputs: outputs as string[], ...withReason }
  }
  const simpleCategory = SIMPLE_VALUES.find((candidate) => candidate === category)
  if (simpleCategory === undefined) throw invalidValue(value, where)
  if (outputs !== undefined) {
    throw settingsError(
      `${where} 去掉 outputs：只有 "category": "build" 才产出文件，${simpleCategory} 不需要写。`,
    )
  }
  return { category: simpleCategory, ...withReason }
}

function buildNeedsOutputs(where: string): DiscoverError {
  return settingsError(
    `${where} 写成 { "category": "build", "outputs": [...] }：构建任务必须给出产出目录，否则命中缓存时文件不会恢复。`,
  )
}

function invalidValue(value: unknown, where: string): DiscoverError {
  return settingsError(
    `${where} 的值 ${JSON.stringify(value)} 不对，改成下面的一种。\n${OVERRIDE_HELP}`,
  )
}

/** 人工判断 → 判断结果。`source` 说明是哪里写的；写了 reason 时一起放进依据 */
export function fromOverride(override: Override, source: string): Classification {
  const detail = typeof override === 'object' ? override.reason : undefined
  const reasons = [detail === undefined ? source : `${source}，原因：${detail}`]
  if (typeof override === 'object' && override.category === 'build') {
    return { category: 'build', outputs: override.outputs, reasons }
  }
  const category = typeof override === 'object' ? override.category : override
  return { category: category === 'ignore' ? 'skip' : category, outputs: [], reasons }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
