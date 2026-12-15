/**
 * 在 TOML 原文里找一个表定义在哪几行，只够改 Codex 的 config.toml 用：不解析值、不引入 TOML 库，
 * 但要分得清哪些行是表头。表数组 `[[x]]` 也是表头；多行字符串、多行数组里长得像表头的行不是。
 */

export interface Range {
  start: number
  /** 不含 */
  end: number
}

/** 一条语句：表头，或者一个键值对（值可能跨多行） */
interface Statement extends Range {
  isHeader: boolean
  /** 值有没有收尾 */
  isClosed: boolean
  /** 表头是表的路径，键值对是所在的表加上自己的键 */
  path: string[]
}

export interface TableDefinition {
  /** `[路径]` 开头、连同子表的段；空行和后面的注释不算在里面 */
  sections: Range[]
  /** 写在上一级表里的：`名字 = { … }`、`名字.键 = …` */
  pairs: Range[]
}

/** 键的一段：不带引号的、双引号的、单引号的 */
const KEY_PART = /^\s*(?:([\w-]+)|("(?:[^"\\]|\\.)*")|'([^']*)')\s*/u

/** 从 text 开头读一个键（`a."b c".d`），返回每一段和剩下的部分；不是键时 undefined */
function readKey(text: string): { path: string[]; rest: string } | undefined {
  const path: string[] = []
  let rest = text
  for (;;) {
    const match = KEY_PART.exec(rest)
    if (match === null) return undefined
    const [whole, bare, basic = '""', literal] = match
    path.push(bare ?? literal ?? unescape(basic))
    rest = rest.slice(whole.length)
    if (!rest.startsWith('.')) return { path, rest }
    rest = rest.slice(1)
  }
}

function unescape(quoted: string): string {
  try {
    return JSON.parse(quoted) as string
  } catch {
    return quoted.slice(1, -1)
  }
}

function readHeader(line: string): string[] | undefined {
  const open = /^\s*\[\[?/u.exec(line)?.[0]
  if (open === undefined) return undefined
  const key = readKey(line.slice(open.length))
  const close = open.trimStart() === '[[' ? ']]' : ']'
  return key?.rest.startsWith(close) === true ? key.path : undefined
}

/** 值里的一个记号：注释、三引号、写在一行里的字符串、括号 */
const VALUE_TOKEN = /#.*|"""|'''|"(?:[^"\\]|\\.)*"|'[^']*'|[[\]{}]/u

const DEPTH_CHANGES = new Map([
  ['[', 1],
  ['{', 1],
  [']', -1],
  ['}', -1],
])

/** 值读到一行的末尾时：还有几层括号没关，在不在多行字符串里（在的话是哪种三引号） */
interface ValueState {
  depth: number
  quote?: string
}

function scanLine(line: string, before: ValueState): ValueState {
  let { depth, quote } = before
  let rest = line
  for (;;) {
    if (quote === undefined) {
      const match = VALUE_TOKEN.exec(rest)
      if (match === null) return { depth }
      const [token] = match
      rest = rest.slice(match.index + token.length)
      if (token === '"""' || token === "'''") quote = token
      else depth += DEPTH_CHANGES.get(token) ?? 0
    } else {
      // 双引号的多行字符串里，反斜杠后面的引号不算收尾
      const visible = quote === '"""' ? rest.replaceAll(/\\./gu, '  ') : rest
      const end = visible.indexOf(quote)
      if (end === -1) return { depth, quote }
      rest = rest.slice(end + quote.length)
      quote = undefined
    }
  }
}

/** 值从 lines[start] 的 text 开始，到哪一行结束（不含）；括号或多行字符串到文件末尾都没收尾时 undefined */
function endOfValue(lines: string[], start: number, text: string): number | undefined {
  let state = scanLine(text, { depth: 0 })
  let end = start + 1
  while (state.quote !== undefined || state.depth > 0) {
    const line = lines[end]
    if (line === undefined) return undefined
    state = scanLine(line, state)
    end += 1
  }
  return end
}

/** 依次读出每条语句；空行、注释和看不懂的行跳过 */
function statementsOf(lines: string[]): Statement[] {
  const statements: Statement[] = []
  let table: string[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    const header = readHeader(line)
    const key = header === undefined ? readKey(line) : undefined
    let end = index + 1
    if (header !== undefined) {
      table = header
      statements.push({ start: index, end, isHeader: true, isClosed: true, path: header })
    } else if (key?.rest.startsWith('=') === true) {
      const valueEnd = endOfValue(lines, index, key.rest.slice(1))
      end = valueEnd ?? lines.length
      const isClosed = valueEnd !== undefined
      statements.push({
        start: index,
        end,
        isHeader: false,
        isClosed,
        path: [...table, ...key.path],
      })
    }
    index = end
  }
  return statements
}

function isInside(path: string[], prefix: string[]): boolean {
  return prefix.every((part, index) => path[index] === part)
}

/** 值没有收尾（括号没关、三引号没配对）的那一行，从 1 数起；这样的文件分不清后面的行属于谁，不能改 */
export function unclosedLine(lines: string[]): number | undefined {
  const statement = statementsOf(lines).find(({ isClosed }) => !isClosed)
  return statement === undefined ? undefined : statement.start + 1
}

/** 名字是 path 的表定义在哪些行；哪里都没有时两个列表都是空的 */
export function findTable(lines: string[], path: string[]): TableDefinition {
  const definition: TableDefinition = { sections: [], pairs: [] }
  let section: Range | undefined
  for (const { start, end, isHeader, path: own } of statementsOf(lines)) {
    if (isHeader && !isInside(own, path)) section = undefined
    if (!isInside(own, path)) continue
    if (section !== undefined) {
      section.end = end
    } else if (isHeader) {
      section = { start, end }
      definition.sections.push(section)
    } else {
      definition.pairs.push({ start, end })
    }
  }
  return definition
}

/** 这个表整个写成了一行 `名字 = { … }`：TOML 不允许再往里加子表 */
export function isInlineTable(lines: string[], path: string[]): boolean {
  return statementsOf(lines).some(
    (statement) =>
      !statement.isHeader &&
      statement.path.length === path.length &&
      isInside(statement.path, path),
  )
}
