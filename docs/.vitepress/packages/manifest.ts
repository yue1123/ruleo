/** 从 package.json 读出页面要展示的字段；package.json 来自 tarball，字段写法不受约束，都要按 unknown 处理 */

import type { ModuleFormat, DependencyGroup } from '../components/packages/types.ts'

export function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

export function textRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

export function textList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

/** author 可以是 `"名字 <邮箱> (网址)"` 或 `{ name, email, url }`，只取名字 */
export function authorName(author: unknown): string | undefined {
  if (typeof author === 'string') return text(author.replace(/\s*[<(].*$/, ''))
  if (typeof author === 'object' && author !== null && 'name' in author) return text(author.name)
  return undefined
}

/** exports 字段（可以任意嵌套）中是否出现某个条件键，如 `types`、`import`、`require` */
function hasCondition(exports: unknown, key: string): boolean {
  if (typeof exports !== 'object' || exports === null) return false
  return Object.entries(exports).some(([name, value]) => name === key || hasCondition(value, key))
}

/** 是否带类型声明：types / typings 字段，或 exports 里有 types 条件 */
export function hasTypes(manifest: Record<string, unknown>): boolean {
  return (
    Boolean(text(manifest.types) ?? text(manifest.typings)) ||
    hasCondition(manifest.exports, 'types')
  )
}

/** 单独判断格式的条件，plainTargets 跳过它们 */
const FORMAT_CONDITIONS = new Set(['import', 'require', 'types'])

/** exports 中不在 import / require / types 条件下的入口文件（字符串入口、default、node 等条件、子路径） */
function plainTargets(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const item of value) plainTargets(item, out)
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (!FORMAT_CONDITIONS.has(key)) plainTargets(item, out)
    }
  }
  return out
}

/** 一个入口文件的格式：.mjs / .cjs 由扩展名决定，其余跟随 package.json 的 type */
function formatOf(file: string, isModule: boolean): ModuleFormat | undefined {
  if (/\.d\.[cm]?ts$/.test(file)) return undefined
  if (file.endsWith('.mjs')) return 'ESM'
  if (file.endsWith('.cjs')) return 'CJS'
  return isModule ? 'ESM' : 'CJS'
}

/**
 * 提供的模块格式：
 * - 有 exports：import 条件 → ESM，require 条件 → CJS，其余入口按扩展名和 type 判断
 * - 没有 exports：main 按扩展名和 type 判断（没写 main 时是 index.js），另有 module 字段时也算 ESM
 */
export function moduleFormats(manifest: Record<string, unknown>): ModuleFormat[] {
  const isModule = manifest.type === 'module'
  const found = new Set<ModuleFormat>()
  const { exports } = manifest
  if (exports === undefined || exports === null) {
    const main = formatOf(text(manifest.main) ?? 'index.js', isModule)
    if (main) found.add(main)
    if (text(manifest.module)) found.add('ESM')
  } else {
    if (hasCondition(exports, 'import')) found.add('ESM')
    if (hasCondition(exports, 'require')) found.add('CJS')
    for (const file of plainTargets(exports)) {
      const format = formatOf(file, isModule)
      if (format) found.add(format)
    }
  }
  return (['ESM', 'CJS'] as const).filter((format) => found.has(format))
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'peerDependencies',
  'optionalDependencies',
  'devDependencies',
] as const

/** 非空的依赖组 */
export function dependencyGroups(manifest: Record<string, unknown>): DependencyGroup[] {
  return DEPENDENCY_FIELDS.map((field) => ({ field, entries: textRecord(manifest[field]) })).filter(
    (group) => Object.keys(group.entries).length > 0,
  )
}
