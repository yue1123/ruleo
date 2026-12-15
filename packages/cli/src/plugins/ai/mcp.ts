/**
 * MCP：团队仓库的 `mcp/mcp.json` 里每个服务渲染成各工具的条目（照 teamai 的 mcp-format.ts），
 * 再只改各工具配置文件里 ruleo 管的那几个条目，别的键、注释（JSONC）、TOML 里其他的段原样保留。
 *
 * 条目上不打标记，归属记在 ruleo 自己的账本里（名字 → 写进去时的哈希）：
 * - 文件里已有同名条目、账本里没有：不是 ruleo 写的，跳过（--force 才覆盖）
 * - 账本里有、文件里的和记下的不一样：你改过，保留（--force 才覆盖）
 * - 团队仓库里删了、文件里的还是 ruleo 写的那样：删掉
 *
 * JSON 用 jsonc-parser 的 modify 改：它会重排插入点所在的那一行，前一个条目整个写在一行里时会被展开成多行，其余不动。
 *
 * `${变量}` 不展开（teamai 会解析成明文写进文件）：Claude Code、Copilot 自己展开 `${变量}`，Cursor 换成它的 `${env:变量}`。
 */

import type { ParseError } from 'jsonc-parser'

import { createHash } from 'node:crypto'
import { parse, modify, applyEdits, printParseErrorCode } from 'jsonc-parser'

import type { ToolId, McpFormat } from './tools.ts'

import { compare } from './compare.ts'

export interface McpServer {
  name: string
  transport: 'http' | 'sse' | 'stdio'
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
  /** 只发给这些工具；不写时发给全部 */
  tools?: ToolId[]
  /** 毫秒 */
  timeout?: number
}

type Entry = Record<string, unknown>

const VARIABLE = /\$\{([A-Za-z_]\w*)\}/gu

function toCursorSyntax(value: string): string {
  return value.replaceAll(VARIABLE, (_whole, name: string) => `\${env:${name}}`)
}

function hasEntries<Value>(record: Record<string, Value> | undefined): boolean {
  return record !== undefined && Object.keys(record).length > 0
}

function renderClaude(server: McpServer): Entry {
  const entry: Entry = { type: server.transport }
  if (server.transport === 'stdio') {
    entry.command = server.command
    if (server.args !== undefined && server.args.length > 0) entry.args = server.args
    if (hasEntries(server.env)) entry.env = server.env
  } else {
    entry.url = server.url
    if (hasEntries(server.headers)) entry.headers = server.headers
  }
  return entry
}

function renderCursor(server: McpServer): Entry {
  const mapValues = (record: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(record).map(([key, value]) => [key, toCursorSyntax(value)]))
  const entry: Entry = {}
  if (server.transport === 'stdio') {
    entry.command = server.command
    if (server.args !== undefined && server.args.length > 0) {
      entry.args = server.args.map((argument) => toCursorSyntax(argument))
    }
    if (server.env !== undefined && hasEntries(server.env)) entry.env = mapValues(server.env)
  } else {
    entry.type = server.transport
    entry.url = toCursorSyntax(server.url ?? '')
    if (server.headers !== undefined && hasEntries(server.headers)) {
      entry.headers = mapValues(server.headers)
    }
  }
  return entry
}

function renderCopilot(server: McpServer): Entry {
  const entry: Entry = {
    type: server.transport === 'stdio' ? 'local' : server.transport,
    tools: ['*'],
  }
  if (server.transport === 'stdio') {
    entry.command = server.command
    entry.args = server.args ?? []
    if (hasEntries(server.env)) entry.env = server.env
  } else {
    entry.url = server.url
    if (hasEntries(server.headers)) entry.headers = server.headers
  }
  if (server.timeout !== undefined) entry.timeout = server.timeout
  return entry
}

/** Codex 的 `[mcp_servers.<名字>]` 段，结尾不带换行 */
export function renderCodex(server: McpServer): string {
  const quote = (text: string): string => JSON.stringify(text)
  const lines = [`[mcp_servers.${server.name}]`]
  if (server.transport === 'stdio') {
    lines.push(
      `command = ${quote(server.command ?? '')}`,
      `args = [${(server.args ?? []).map((argument) => quote(argument)).join(', ')}]`,
    )
  } else {
    lines.push(`url = ${quote(server.url ?? '')}`)
  }
  if (server.timeout !== undefined) {
    lines.push(`startup_timeout_sec = ${String(Math.ceil(server.timeout / 1000))}`)
  }
  const table = server.transport === 'stdio' ? server.env : server.headers
  if (table !== undefined && hasEntries(table)) {
    lines.push(
      '',
      `[mcp_servers.${server.name}.${server.transport === 'stdio' ? 'env' : 'http_headers'}]`,
    )
    for (const [key, value] of Object.entries(table)) {
      lines.push(`${/^[\w-]+$/u.test(key) ? key : quote(key)} = ${quote(value)}`)
    }
  }
  return lines.join('\n')
}

/** JSON 格式的条目；codex 是 TOML，用 renderCodex */
export function renderEntry(format: Exclude<McpFormat, 'codex'>, server: McpServer): Entry {
  switch (format) {
    case 'claude': {
      return renderClaude(server)
    }
    case 'cursor': {
      return renderCursor(server)
    }
    case 'copilot': {
      return renderCopilot(server)
    }
    case 'antigravity': {
      const { type: _transport, ...entry } = renderClaude(server)
      return entry
    }
  }
}

export function hashOf(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}

/** 一个条目这次的结果 */
interface McpChange {
  name: string
  action: 'add' | 'current' | 'keep' | 'remove' | 'skip' | 'update'
}

export interface McpMerge {
  /** 改后的全文；undefined 表示文件没有可写的内容（新建前就没东西要写） */
  text: string | undefined
  changes: McpChange[]
  /** 新的账本：名字 → 哈希 */
  ledger: Record<string, string>
}

interface MergeInput<Value> {
  /** 期望的条目：名字 → 渲染结果 */
  desired: Map<string, Value>
  /** 上次写进去的：名字 → 哈希 */
  ledger: Record<string, string>
  isForced: boolean
}

const WRITES = new Set<McpChange['action']>(['add', 'update', 'remove'])

interface Decision {
  name: string
  action: McpChange['action']
  wanted: string | undefined
  recorded: string | undefined
}

interface Hashes {
  wanted: string | undefined
  current: string | undefined
  recorded: string | undefined
}

/** 已有条目和期望、账本比较，决定每个名字怎么办（JSON、TOML 共用） */
function decide(
  { wanted, current, recorded }: Hashes,
  isForced: boolean,
): McpChange['action'] | undefined {
  if (wanted === undefined) {
    if (recorded === undefined || current === undefined) return undefined
    return current === recorded || isForced ? 'remove' : 'keep'
  }
  if (current === undefined) return 'add'
  if (current === wanted) return 'current'
  if (recorded === undefined) return isForced ? 'update' : 'skip'
  return current === recorded || isForced ? 'update' : 'keep'
}

/**
 * 按名字逐个决定。`hashes(name)` 给出期望的和文件里现有的哈希；
 * `apply` 在每个要改的名字上调用（按名字排序，TOML 每改一段行号都会变，要在改完上一段之后再找下一段）。
 */
function reconcile<Value>(
  input: MergeInput<Value>,
  hashes: (name: string) => Omit<Hashes, 'recorded'>,
  apply: (decision: Decision) => void,
): { changes: McpChange[]; ledger: Record<string, string> } {
  const names = [...new Set([...input.desired.keys(), ...Object.keys(input.ledger)])].toSorted(
    compare,
  )
  const changes: McpChange[] = []
  const ledger: Record<string, string> = {}
  for (const name of names) {
    const recorded = input.ledger[name]
    const { wanted, current } = hashes(name)
    const action = decide({ wanted, current, recorded }, input.isForced)
    if (action === undefined) continue
    changes.push({ name, action })
    // 你改过又保留下来的（keep）：期望的还在就留在账本里，下次照样认得出是你改过的
    if (wanted !== undefined && ['add', 'update', 'current'].includes(action)) ledger[name] = wanted
    if (wanted !== undefined && recorded !== undefined && action === 'keep') ledger[name] = recorded
    if (WRITES.has(action)) apply({ name, action, wanted, recorded })
  }
  return { changes, ledger }
}

export class McpParseError extends Error {}

/** JSON / JSONC 文件（`mcpServers` 下的条目） */
export function mergeJson(text: string | undefined, input: MergeInput<Entry>): McpMerge {
  const errors: ParseError[] = []
  const parsed: unknown =
    text === undefined ? {} : parse(text, errors, { allowTrailingComma: true })
  if (errors.length > 0 || !isRecord(parsed)) {
    const reason = errors[0] === undefined ? '顶层不是对象' : printParseErrorCode(errors[0].error)
    throw new McpParseError(reason)
  }
  const servers = isRecord(parsed.mcpServers) ? parsed.mcpServers : {}
  let next = text ?? '{}\n'
  const formattingOptions = detectFormatting(next)
  const { changes, ledger } = reconcile(
    input,
    (name) => {
      const entry = input.desired.get(name)
      const existing = servers[name]
      return {
        wanted: entry === undefined ? undefined : hashOf(JSON.stringify(entry)),
        current: existing === undefined ? undefined : hashOf(JSON.stringify(existing)),
      }
    },
    ({ name, action }) => {
      const value = action === 'remove' ? undefined : input.desired.get(name)
      next = applyEdits(next, modify(next, ['mcpServers', name], value, { formattingOptions }))
    },
  )
  return { text: isChanged(changes) ? next : text, changes, ledger }
}

function detectFormatting(text: string): { insertSpaces: boolean; tabSize: number; eol: string } {
  const indent = /\n([\t ]+)\S/u.exec(text)?.[1] ?? '  '
  return {
    insertSpaces: !indent.startsWith('\t'),
    tabSize: indent.startsWith('\t') ? 1 : indent.length,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  }
}

/** ruleo 新建、又什么都没剩下的 JSON 文件可以删掉 */
export function isEmptyMcpJson(text: string): boolean {
  const parsed: unknown = parse(text)
  if (!isRecord(parsed)) return false
  const keys = Object.keys(parsed)
  if (keys.length === 0) return true
  return (
    keys.length === 1 && isRecord(parsed.mcpServers) && Object.keys(parsed.mcpServers).length === 0
  )
}

/** Codex 的 config.toml：按文本找 `[mcp_servers.<名字>]` 和它的子表，文件其余部分逐字节不动 */
export function mergeToml(text: string | undefined, input: MergeInput<string>): McpMerge {
  const eol = text?.includes('\r\n') === true ? '\r\n' : '\n'
  const normalized = (text ?? '').replaceAll('\r\n', '\n')
  let lines = normalized === '' ? [] : normalized.replace(/\n$/u, '').split('\n')
  const { changes, ledger } = reconcile(
    input,
    (name) => {
      const block = input.desired.get(name)
      const range = findTomlSection(lines, name)
      const section =
        range === undefined ? undefined : trimBlank(lines.slice(range.start, range.end))
      return {
        wanted: block === undefined ? undefined : hashOf(block),
        current: section === undefined ? undefined : hashOf(section.join('\n')),
      }
    },
    ({ name, action }) => {
      lines = editToml(lines, action, findTomlSection(lines, name), input.desired.get(name))
    },
  )
  if (!isChanged(changes)) return { text, changes, ledger }
  const joined = trimBlank(lines).join('\n')
  return { text: joined === '' ? '' : `${joined}\n`.split('\n').join(eol), changes, ledger }
}

function editToml(
  lines: string[],
  action: McpChange['action'],
  range: { start: number; end: number } | undefined,
  block: string | undefined,
): string[] {
  if (action === 'remove' && range !== undefined) {
    // 段后面到下一个表头之间的空行也在 range 里，一起去掉
    return [...lines.slice(0, range.start), ...lines.slice(range.end)]
  }
  if (action === 'update' && range !== undefined && block !== undefined) {
    const old = lines.slice(range.start, range.end)
    const blank = Array.from({ length: old.length - trimBlank(old).length }, () => '')
    return [
      ...lines.slice(0, range.start),
      ...block.split('\n'),
      ...blank,
      ...lines.slice(range.end),
    ]
  }
  if (action === 'add' && block !== undefined) {
    const body = trimBlank(lines)
    return body.length === 0 ? block.split('\n') : [...body, '', ...block.split('\n')]
  }
  return lines
}

function isChanged(changes: McpChange[]): boolean {
  return changes.some(({ action }) => WRITES.has(action))
}

/** `[mcp_servers.名字]` 到下一个不属于它的表头之前（含它的子表） */
function findTomlSection(
  lines: string[],
  name: string,
): { start: number; end: number } | undefined {
  const header = (line: string): string | undefined =>
    /^\s*\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/u.exec(line)?.[1]
  const own = new Set([`mcp_servers.${name}`, `mcp_servers."${name}"`])
  const start = lines.findIndex((line) => {
    const key = header(line)
    return key !== undefined && own.has(key)
  })
  if (start === -1) return undefined
  let end = start + 1
  for (; end < lines.length; end += 1) {
    const key = header(lines[end] ?? '')
    if (key === undefined) continue
    const isChild = [...own].some((prefix) => key.startsWith(`${prefix}.`))
    if (!isChild) break
  }
  return { start, end }
}

function trimBlank(lines: string[]): string[] {
  let end = lines.length
  while (end > 0 && (lines[end - 1] ?? '').trim() === '') end -= 1
  return lines.slice(0, end)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
