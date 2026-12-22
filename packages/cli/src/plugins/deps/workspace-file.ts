/**
 * pnpm-workspace.yaml 里的 catalog：读出来，在原文上改版本、加条目。
 * yaml 只用来找位置，文字自己拼：整份重新输出会动到注释、引号和空行（`pnpm update` 就是这样，注释全没了）。
 */

import type { Pair, YAMLMap, Document } from 'yaml'

import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { isMap, isScalar, stringify, parseDocument } from 'yaml'

import { stringEntries } from './manifest.ts'
import { dependencyError } from './errors.ts'
import { isRecord, compareStrings } from '../../index.ts'

export const WORKSPACE_FILE = 'pnpm-workspace.yaml'
/** `catalog:` 不写名字时指的那个，写在顶层的 catalog 或 catalogs.default */
export const DEFAULT_CATALOG = 'default'

export interface CatalogEntry {
  catalog: string
  name: string
  range: string
}

export interface WorkspaceFile {
  entries: CatalogEntry[]
  /** updateConfig.ignoreDependencies */
  ignored: string[]
  /** overrides 固定了版本的 */
  overridden: string[]
}

const EMPTY: WorkspaceFile = { entries: [], ignored: [], overridden: [] }

export function readWorkspaceFile(root: string): WorkspaceFile {
  const file = path.join(root, WORKSPACE_FILE)
  if (!existsSync(file)) return EMPTY
  const content: unknown = parse(readFileSync(file, 'utf8')).toJS()
  if (!isRecord(content)) return EMPTY
  const named = isRecord(content.catalogs) ? content.catalogs : {}
  return {
    entries: [
      ...entriesOf(DEFAULT_CATALOG, content.catalog),
      ...Object.entries(named).flatMap(([catalog, entries]) => entriesOf(catalog, entries)),
    ],
    ignored: ignoredIn(content),
    overridden: overriddenIn(content.overrides),
  }
}

/** `updateConfig.ignoreDependencies`；package.json 的 pnpm 字段里也是这个形状 */
export function ignoredIn(settings: unknown): string[] {
  if (!isRecord(settings) || !isRecord(settings.updateConfig)) return []
  const { ignoreDependencies } = settings.updateConfig
  if (!Array.isArray(ignoreDependencies)) return []
  return ignoreDependencies.filter((name) => typeof name === 'string')
}

/**
 * overrides 里固定了版本的依赖。只算键是依赖名的：`foo@<1.2.3`、`a>foo` 只管一部分情况，多半是修安全漏洞用的；
 * 值写成 `catalog:`、`$foo` 的跟着别处的版本走，不算固定
 */
export function overriddenIn(overrides: unknown): string[] {
  return Object.entries(stringEntries(overrides))
    .filter(
      ([name, version]) =>
        /^(?:@[^/@>]+\/)?[^/@>]+$/u.test(name) && !/^(?:catalog:|\$)/u.test(version),
    )
    .map(([name]) => name)
}

function entriesOf(catalog: string, value: unknown): CatalogEntry[] {
  if (!isRecord(value)) return []
  // 不带引号的 5、1.2 会读成数字
  return Object.entries(value).map(([name, range]) => ({ catalog, name, range: String(range) }))
}

/** 把 catalog 里的一条写成 `range`：有就改，没有就加；返回改好的全文 */
export function setCatalogEntry(source: string, { catalog, name, range }: CatalogEntry): string {
  const document = parse(source)
  const location = locate(document, catalog)
  const map = document.getIn(location)
  const result = edit(source, document, { location, map, name, range })
  // 位置是自己算的：写之前再读一遍，读出来不是要的就不写
  if (parse(result).getIn([...location, name]) !== range) {
    throw unreadable(`没能把 ${name} 写进 ${location.join('.')}`)
  }
  return result
}

interface Target {
  location: string[]
  map: unknown
  name: string
  range: string
}

function edit(source: string, document: Document, { location, map, name, range }: Target): string {
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const line = `${scalar(name)}: ${scalar(range)}`
  if (map === undefined) {
    // 只会是默认的 catalog：别的 catalog 是读出来的，一定在文件里
    const separator = source === '' ? '' : source.endsWith('\n') ? newline : newline.repeat(2)
    return `${source}${separator}catalog:${newline}  ${line}${newline}`
  }
  if (map === null) return insertAfter(source, headerEnd(document, location), `  ${line}`, newline)
  if (!isMap(map)) throw unreadable(`${location.join('.')} 不是「依赖名: 版本」的列表`)

  const existing = document.getIn([...location, name], true)
  if (existing !== undefined) {
    if (!isScalar(existing) || !existing.range) throw unreadable(`${name} 的版本不是一个普通的值`)
    const [start, end] = existing.range
    return `${source.slice(0, start)}${scalar(range)}${source.slice(end)}`
  }
  if (map.flow === true) throw unreadable(`${location.join('.')} 写在了一行的花括号里`)
  const previous = previousItem(map, name)
  const first = map.items[0]
  const column = first === undefined ? 2 : columnOf(source, startOf(first))
  const after = previous === undefined ? headerEnd(document, location) : endOf(previous)
  return insertAfter(source, after, `${' '.repeat(column)}${line}`, newline)
}

/** 原来按名字排着序就插在对应的位置，否则放最后；放最前面时是 undefined */
function previousItem(map: YAMLMap, name: string): Pair | undefined {
  const names = map.items.map((item) => keyOf(item))
  const isSorted = names.every(
    (current, index) => index === 0 || compareStrings(names[index - 1] ?? '', current) <= 0,
  )
  return isSorted
    ? map.items.findLast((item) => compareStrings(keyOf(item), name) < 0)
    : map.items.at(-1)
}

/**
 * 在 `offset` 所在的那一行后面加一行。总是接在上一条后面，不是插在下一条前面：
 * 下一条上面的注释是讲下一条的，不能被隔开
 */
function insertAfter(source: string, offset: number, line: string, newline: string): string {
  const end = source.indexOf('\n', offset)
  if (end === -1) return `${source}${newline}${line}${newline}`
  return `${source.slice(0, end + 1)}${line}${newline}${source.slice(end + 1)}`
}

/** 默认的 catalog 有两种写法，用文件里已经有的那种 */
function locate(document: Document, catalog: string): string[] {
  if (catalog !== DEFAULT_CATALOG) return ['catalogs', catalog]
  return document.hasIn(['catalogs', DEFAULT_CATALOG]) ? ['catalogs', DEFAULT_CATALOG] : ['catalog']
}

/** `catalog:` 这个键结束的位置 */
function headerEnd(document: Document, location: string[]): number {
  const parent = location.length === 1 ? document.contents : document.getIn(location.slice(0, -1))
  const pair = isMap(parent)
    ? parent.items.find((item) => keyOf(item) === location.at(-1))
    : undefined
  if (pair === undefined || !isScalar(pair.key) || !pair.key.range) {
    throw unreadable(`找不到 ${location.join('.')} 在哪一行`)
  }
  return pair.key.range[1]
}

function keyOf({ key }: Pair): string {
  return String(isScalar(key) ? key.value : key)
}

function startOf({ key }: Pair): number {
  if (!isScalar(key) || !key.range) throw unreadable('catalog 里有看不懂的条目')
  return key.range[0]
}

function endOf({ key, value }: Pair): number {
  const last = isScalar(value) && value.range ? value : key
  if (!isScalar(last) || !last.range) throw unreadable('catalog 里有看不懂的条目')
  return last.range[1]
}

function columnOf(source: string, offset: number): number {
  return offset - (source.lastIndexOf('\n', offset - 1) + 1)
}

/** 该加引号时加单引号：`@` 开头的名字、`*`、会被读成数字的 5 */
function scalar(value: string): string {
  return stringify(value, { singleQuote: true, lineWidth: 0 }).trim()
}

function parse(source: string): Document {
  const document = parseDocument(source)
  const [error] = document.errors
  if (error !== undefined) throw unreadable(error.message, error)
  return document
}

function unreadable(why: string, cause?: unknown): Error {
  return dependencyError(
    'WORKSPACE_FILE_INVALID',
    `把 ${WORKSPACE_FILE} 的 catalog 写成每行一条「依赖名: 版本」再重试：${why}。`,
    cause,
  )
}
