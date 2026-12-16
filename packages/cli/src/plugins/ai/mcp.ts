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
 * `${变量}` 不展开（teamai 会解析成明文写进文件）：Claude Code、Copilot 自己展开 `${变量}`，Cursor 换成它的 `${env:变量}`，
 * Codex 换成按变量名取值的字段（见 codexFields）。Antigravity 的文档没写会不会展开（https://antigravity.google/docs/mcp），
 * 也没有按变量名取值的字段，照原样写，限制写在 docs/reference/ruleo.md#ai-team。
 */

import type { ParseError } from 'jsonc-parser'

import { createHash } from 'node:crypto'
import { parse, modify, applyEdits, printParseErrorCode } from 'jsonc-parser'

import type { Range, TableDefinition } from './toml.ts'
import type { ToolId, McpFormat, Transport } from './tools.ts'

import { compare } from './compare.ts'
import { findTable, unclosedLine, isInlineTable } from './toml.ts'

export interface McpServer {
  name: string
  /** 写在团队仓库的哪个文件里 */
  origin: string
  transport: Transport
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

/** Codex 的 config.toml 里放 MCP 服务的表 */
const SERVERS = 'mcp_servers'

const VARIABLE = /\$\{([A-Za-z_]\w*)\}/gu
const ANY_VARIABLE = /\$\{[A-Za-z_]\w*\}/u

function toCursorSyntax(value: string): string {
  return value.replaceAll(VARIABLE, (_whole, name: string) => `\${env:${name}}`)
}

function hasEntries<Value>(
  record: Record<string, Value> | undefined,
): record is Record<string, Value> {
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

/** 和 Claude Code 一样，只是不写 type；超时是整数秒，同时管连接和每次工具调用 */
function renderAntigravity(server: McpServer): Entry {
  const { type: _transport, ...entry } = renderClaude(server)
  if (server.timeout !== undefined) entry.timeoutSeconds = toSeconds(server.timeout)
  return entry
}

/** 往上取整：不到一秒的不会变成 0 */
function toSeconds(milliseconds: number): number {
  return Math.ceil(milliseconds / 1000)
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
    if (hasEntries(server.env)) entry.env = mapValues(server.env)
  } else {
    entry.type = server.transport
    entry.url = toCursorSyntax(server.url ?? '')
    if (hasEntries(server.headers)) {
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

interface CodexFields {
  /** 原样写的：`env` 或 `http_headers` */
  values: Record<string, string>
  /** `env_vars`：把同名的环境变量传给服务 */
  forwarded: string[]
  /** `env_http_headers`：请求头 → 从哪个环境变量取值 */
  headerVariables: Record<string, string>
  /** `bearer_token_env_var` */
  bearer?: string
}

/** 整个值就是一个 `${变量}`；Authorization 前面还可以有 `Bearer ` */
const WHOLE_VARIABLE = /^\$\{([A-Za-z_]\w*)\}$/u
const BEARER_VARIABLE = /^Bearer \$\{([A-Za-z_]\w*)\}$/u

/**
 * Codex 不展开 `${变量}`，只有几个字段按变量名取值，能对应上的换成它们：
 * - `env` 里名字相同的 `KEY: "${KEY}"` → `env_vars`（它只能原名传过去，改不了名字）
 * - 请求头整个是 `${变量}` → `env_http_headers`；`Authorization: Bearer ${变量}` → `bearer_token_env_var`
 *
 * 依据：文档 https://developers.openai.com/codex/mcp 只写了这几个按名字取值的字段；源码里 `env`、`http_headers` 的值是原样用的
 * @see https://github.com/openai/codex/blob/f3fbc8be3a185f7264fe6c065c402125c8f0beed/codex-rs/rmcp-client/src/utils.rs
 */
function codexFields(server: McpServer): CodexFields {
  const fields: CodexFields = { values: {}, forwarded: [], headerVariables: {} }
  const isStdio = server.transport === 'stdio'
  const source = (isStdio ? server.env : server.headers) ?? {}
  for (const [key, value] of Object.entries(source)) {
    const variable = WHOLE_VARIABLE.exec(value)?.[1]
    const bearer = BEARER_VARIABLE.exec(value)?.[1]
    if (isStdio && variable === key) fields.forwarded.push(key)
    else if (!isStdio && variable !== undefined) fields.headerVariables[key] = variable
    else if (!isStdio && bearer !== undefined && key.toLowerCase() === 'authorization') {
      fields.bearer = bearer
    } else fields.values[key] = value
  }
  return fields
}

/** 写给 Codex 时没有对应字段、只能原样写进去的 `${变量}` 在哪里（Codex 会把它当成普通文字） */
export function literalVariables(server: McpServer): string[] {
  const isStdio = server.transport === 'stdio'
  const sources: [string, string[]][] = [
    ['command', [server.command ?? '']],
    ['args', server.args ?? []],
    ['url', [server.url ?? '']],
  ]
  for (const [key, value] of Object.entries(codexFields(server).values)) {
    sources.push([`${isStdio ? 'env' : 'headers'}.${key}`, [value]])
  }
  return sources
    .filter(([, values]) => values.some((value) => ANY_VARIABLE.test(value)))
    .map(([place]) => place)
}

/** Codex 的 `[mcp_servers.<名字>]` 段，结尾不带换行 */
export function renderCodex(server: McpServer): string {
  const quote = (text: string): string => JSON.stringify(text)
  const list = (items: string[]): string => `[${items.map((item) => quote(item)).join(', ')}]`
  const { values, forwarded, headerVariables, bearer } = codexFields(server)
  const header = `${SERVERS}.${server.name}`
  const lines = [`[${header}]`]
  if (server.transport === 'stdio') {
    lines.push(`command = ${quote(server.command ?? '')}`, `args = ${list(server.args ?? [])}`)
    if (forwarded.length > 0) lines.push(`env_vars = ${list(forwarded)}`)
  } else {
    lines.push(`url = ${quote(server.url ?? '')}`)
    if (bearer !== undefined) lines.push(`bearer_token_env_var = ${quote(bearer)}`)
  }
  if (server.timeout !== undefined) {
    lines.push(`startup_timeout_sec = ${String(toSeconds(server.timeout))}`)
  }
  const tables: [string, Record<string, string>][] = [
    [server.transport === 'stdio' ? 'env' : 'http_headers', values],
    ['env_http_headers', headerVariables],
  ]
  for (const [name, table] of tables) {
    if (!hasEntries(table)) continue
    lines.push('', `[${header}.${name}]`)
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
      return renderAntigravity(server)
    }
  }
}

export function hashOf(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}

/** 一个条目这次的结果 */
interface McpChange {
  name: string
  /** deferred：自动同步时不写，等使用者自己 pull */
  action: 'add' | 'current' | 'deferred' | 'keep' | 'remove' | 'skip' | 'update'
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
  /** 只在 add、update 时不写的名字 */
  held?: Set<string>
  isForced: boolean
}

const WRITES = new Set<McpChange['action']>(['add', 'update', 'remove'])

interface Hashes {
  wanted: string | undefined
  current: string | undefined
  recorded: string | undefined
}

/** 已有条目和期望、账本比较，决定每个名字怎么办（MCP 的 JSON、TOML 和 hook 共用） */
export function decide(
  { wanted, current, recorded }: Hashes,
  isForced: boolean,
): Exclude<McpChange['action'], 'deferred'> | undefined {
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
  apply: (change: McpChange) => void,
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
    if (input.held?.has(name) === true && (action === 'add' || action === 'update')) {
      changes.push({ name, action: 'deferred' })
      if (recorded !== undefined) ledger[name] = recorded
      continue
    }
    changes.push({ name, action })
    // 恰好一样、但账本里没有的不是 ruleo 写的：不记账，以后也不更新、不删（--force 才认领）
    const isOwned = action !== 'current' || recorded !== undefined || input.isForced
    // 你改过又保留下来的（keep）：期望的还在就留在账本里，下次照样认得出是你改过的
    if (wanted !== undefined && isOwned && ['add', 'update', 'current'].includes(action)) {
      ledger[name] = wanted
    }
    if (wanted !== undefined && recorded !== undefined && action === 'keep') ledger[name] = recorded
    if (WRITES.has(action)) apply({ name, action })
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
  const { mcpServers: servers = {} } = parsed
  if (!isRecord(servers)) throw new McpParseError('mcpServers 不是对象')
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

export function detectFormatting(text: string): {
  insertSpaces: boolean
  tabSize: number
  eol: string
} {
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

/**
 * Codex 的 config.toml：按文本找 `[mcp_servers.<名字>]` 和它的子表，文件其余部分逐字节不动。
 * 写在 `[mcp_servers]` 下面的 `名字 = { … }`、分在几处的子表也算这个名字的（不是 ruleo 的写法，要 --force 才动）
 */
export function mergeToml(text: string | undefined, input: MergeInput<string>): McpMerge {
  const eol = text?.includes('\r\n') === true ? '\r\n' : '\n'
  const normalized = (text ?? '').replaceAll('\r\n', '\n')
  let lines = normalized === '' ? [] : normalized.replace(/\n$/u, '').split('\n')
  const unclosed = unclosedLine(lines)
  if (unclosed !== undefined) {
    throw new McpParseError(`第 ${String(unclosed)} 行的括号或引号没有收尾`)
  }
  if (isInlineTable(lines, [SERVERS])) {
    throw new McpParseError(`${SERVERS} 整个写成了一行，换成 [${SERVERS}.名字] 的写法`)
  }
  const { changes, ledger } = reconcile(
    input,
    (name) => {
      const block = input.desired.get(name)
      const ranges = rangesOf(findTable(lines, [SERVERS, name]))
      const current = ranges.flatMap(({ start, end }) => lines.slice(start, end))
      return {
        wanted: block === undefined ? undefined : hashOf(block),
        current: ranges.length === 0 ? undefined : hashOf(current.join('\n')),
      }
    },
    ({ name }) => {
      lines = replaceTable(lines, findTable(lines, [SERVERS, name]), input.desired.get(name))
    },
  )
  if (!isChanged(changes)) return { text, changes, ledger }
  const joined = trimBlank(lines).join('\n')
  return { text: joined === '' ? '' : `${joined}\n`.split('\n').join(eol), changes, ledger }
}

function rangesOf({ sections, pairs }: TableDefinition): Range[] {
  return [...pairs, ...sections].toSorted((a, b) => a.start - b.start)
}

/** 去掉这个名字原来的定义，换成 block（undefined 是删掉）：原来有段时写在第一段的位置，没有时加在末尾 */
function replaceTable(
  lines: string[],
  definition: TableDefinition,
  block: string | undefined,
): string[] {
  const [place] = definition.sections
  const added = block?.split('\n') ?? []
  let next = lines
  // 从后往前改，前面的行号不变
  for (const range of rangesOf(definition).toReversed()) {
    const isPlace = range === place && block !== undefined
    let { end } = range
    // 段去掉了，它后面的空行也一起去掉
    if (!isPlace && definition.sections.includes(range)) {
      while (end < next.length && (next[end] ?? '').trim() === '') end += 1
    }
    next = [...next.slice(0, range.start), ...(isPlace ? added : []), ...next.slice(end)]
  }
  if (place !== undefined || block === undefined) return next
  const body = trimBlank(next)
  return body.length === 0 ? added : [...body, '', ...added]
}

function isChanged(changes: McpChange[]): boolean {
  return changes.some(({ action }) => WRITES.has(action))
}

function trimBlank(lines: string[]): string[] {
  let end = lines.length
  while (end > 0 && (lines[end - 1] ?? '').trim() === '') end -= 1
  return lines.slice(0, end)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
