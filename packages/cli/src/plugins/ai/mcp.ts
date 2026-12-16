/**
 * MCP：团队仓库的 `mcp/mcp.json` 里每个服务渲染成各工具的条目（照 teamai 的 mcp-format.ts）。写进配置文件见 mcp-file.ts。
 *
 * `${变量}` 不展开（teamai 会解析成明文写进文件）：Claude Code、Copilot 自己展开 `${变量}`，Cursor 换成它的 `${env:变量}`，
 * Codex 换成按变量名取值的字段（见 codexFields）。Antigravity 的文档没写会不会展开（https://antigravity.google/docs/mcp），
 * 也没有按变量名取值的字段，照原样写，限制写在 docs/reference/ruleo.md#ai-team。
 */

import type { ToolId, McpFormat, Transport } from './tools.ts'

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
export const SERVERS = 'mcp_servers'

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

/** 变量换成 Cursor 的写法；和 Claude Code 的差别是本地的服务不写 type */
function renderCursor(server: McpServer): Entry {
  const convert = (record: Record<string, string> = {}): Record<string, string> =>
    Object.fromEntries(Object.entries(record).map(([key, value]) => [key, toCursorSyntax(value)]))
  const { type, ...entry } = renderClaude({
    ...server,
    args: server.args?.map((argument) => toCursorSyntax(argument)),
    env: convert(server.env),
    url: toCursorSyntax(server.url ?? ''),
    headers: convert(server.headers),
  })
  return server.transport === 'stdio' ? entry : { type, ...entry }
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
