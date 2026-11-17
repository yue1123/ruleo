/**
 * 人工判断结果：写在各包 package.json 的 `turboDiscover` 字段里。
 *
 *   "turboDiscover": {
 *     "scripts": { "typegen": "side-effect", "export": { "category": "build", "outputs": ["out/**"] } },
 *     "tools": { "my-generator": "check" }
 *   }
 *
 * `scripts` 只作用于本包的脚本；`tools` 告诉发现程序某个不认识的工具属于哪一类，
 * 写在根目录 package.json 里时作用于所有包，写在子包里时只作用于该包。
 */

import type { Classification } from './types.ts'

export class DiscoverError extends Error {
  override name = 'DiscoverError'
}

/** 人工判断的取值；`build` 必须写成对象并给出 outputs */
export type Override =
  'check' | 'ignore' | 'persistent' | 'side-effect' | { category: 'build'; outputs: string[] }

export interface Settings {
  scripts: Record<string, Override>
  tools: Record<string, Override>
}

export const SETTINGS_KEY = 'turboDiscover'

const SIMPLE_VALUES = ['check', 'persistent', 'side-effect', 'ignore'] as const

export const OVERRIDE_HELP =
  '可选值：check（只检查，不产出文件）、persistent（一直运行）、side-effect（改源码或有副作用）、' +
  'ignore（不归 turbo 管）、{ "category": "build", "outputs": ["dist/**"] }（产出文件）'

/** 读取并校验一个 package.json 里的设置；写错时报错，第一行说明怎么改 */
export function readSettings(packageJson: Record<string, unknown>, file: string): Settings {
  const raw = packageJson[SETTINGS_KEY]
  if (raw === undefined) return { scripts: {}, tools: {} }
  if (!isRecord(raw))
    throw new DiscoverError(`${file} 的 ${SETTINGS_KEY} 要写成对象。\n${OVERRIDE_HELP}`)
  const unknownKeys = Object.keys(raw).filter((key) => key !== 'scripts' && key !== 'tools')
  if (unknownKeys.length > 0) {
    throw new DiscoverError(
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
    throw new DiscoverError(`${where} 要写成对象，键是名字，值是类别。\n${OVERRIDE_HELP}`)
  const overrides: Record<string, Override> = {}
  for (const [name, value] of Object.entries(raw)) {
    overrides[name] = readOverride(value, `${where}.${name}`)
  }
  return overrides
}

function readOverride(value: unknown, where: string): Override {
  if (typeof value === 'string' && (SIMPLE_VALUES as readonly string[]).includes(value)) {
    return value as Override
  }
  if (value === 'build') {
    throw new DiscoverError(
      `${where} 写成 { "category": "build", "outputs": [...] }：构建任务必须给出产出目录，否则命中缓存时文件不会恢复。`,
    )
  }
  if (isRecord(value) && value.category === 'build') {
    const { outputs } = value
    const valid =
      Array.isArray(outputs) &&
      outputs.length > 0 &&
      outputs.every((output) => typeof output === 'string' && output.length > 0)
    if (!valid)
      throw new DiscoverError(`${where} 的 outputs 要写成非空的 glob 数组，如 ["dist/**"]。`)
    return { category: 'build', outputs: outputs as string[] }
  }
  throw new DiscoverError(
    `${where} 的值 ${JSON.stringify(value)} 不对，改成下面的一种。\n${OVERRIDE_HELP}`,
  )
}

/** 人工判断 → 判断结果 */
export function fromOverride(override: Override, reason: string): Classification {
  if (typeof override === 'object')
    return { category: 'build', outputs: override.outputs, reasons: [reason] }
  return { category: override === 'ignore' ? 'skip' : override, outputs: [], reasons: [reason] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
