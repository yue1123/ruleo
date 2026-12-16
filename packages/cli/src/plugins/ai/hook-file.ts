/**
 * 各工具的 hook 配置文件：团队的 hook 渲染成条目，再只增删改 ruleo 自己的那几个条目，别的条目、设置和注释（JSONC）原样保留。
 *
 * | 写法        | 工具               | 条目在哪                  | 条目                                                        |
 * | ----------- | ------------------ | ------------------------- | ----------------------------------------------------------- |
 * | nested      | Claude Code、Codex | `hooks.<事件>[]`          | `{ matcher, hooks: [{ type, command, timeout }] }`          |
 * | cursor      | Cursor             | `hooks.<事件>[]`          | `{ command, matcher, timeout }`，文件要有 `version: 1`      |
 * | copilot     | GitHub Copilot     | `hooks.<事件>[]`          | `{ type, bash, matcher, timeoutSec }`，文件要有 `version: 1` |
 * | antigravity | Antigravity        | `ruleo.<事件>[]`（分组名） | 工具调用前后同 nested，其余直接是 `{ type, command, timeout }` |
 *
 * 命令前面加一句什么都不做的 `: ruleo-hook <名字>;` 认出是哪一条：你改过的也认得出来，不会再加一条重复的。
 */

import type { ParseError } from 'jsonc-parser'

import { parse, modify, applyEdits, printParseErrorCode } from 'jsonc-parser'

import type { TeamHook } from './hooks.ts'
import type { HookRecord } from './state.ts'
import type { Scope, ToolId, HookFormat } from './tools.ts'

import { TOOLS } from './tools.ts'
import { hookDirectory } from './hooks.ts'
import { launcherCommand } from './launcher.ts'
import { isRecord, compareStrings } from '../../index.ts'
import { decide, hashOf, McpParseError, detectFormatting } from './mcp.ts'

export interface HookEntry {
  /** 这个工具里的事件名 */
  event: string
  value: Record<string, unknown>
  version: string
}

/** 命令前面的标记 */
function markerOf(name: string): string {
  return `: ruleo-hook ${name}; `
}

/** 单引号里只有单引号要转义 */
function shellQuote(text: string): string {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`
}

/**
 * Cursor 和 Copilot 也读 Claude Code 的配置（https://docs.grok.com/build/agents-window/reference/third-party-hooks、
 * https://docs.github.com/en/copilot/reference/hooks-reference），它们自己的那份另外写了，从 Claude 的配置运行时直接退出。
 * CURSOR_VERSION 在 Cursor 的文档里；COPILOT_PROJECT_DIR 文档没写，照 teamai 的 claude-hook-host.ts，它没有了就会运行两次。
 */
const ONLY_CLAUDE = '[ -z "$CURSOR_VERSION$COPILOT_PROJECT_DIR" ] || exit 0; '

/** 自动同步的那一条在账本和标记里的名字：团队的 hook 名里不能有冒号，不会重名 */
export const AUTO_SYNC = 'ruleo:auto-sync'

/** 自动同步的条目：命令是固定的，以后升级也不变（Codex 按内容信任，一变就要重新信任） */
export function renderAutoSync(tool: ToolId, scope: Scope): HookEntry {
  const { format, events } = TOOLS[tool].hooks
  const event = events.SessionStart ?? 'SessionStart'
  const command = `${markerOf(AUTO_SYNC)}${tool === 'claude' ? ONLY_CLAUDE : ''}${launcherCommand(scope)}`
  const parts = { command, matcher: undefined, timeout: 10, event: 'SessionStart' }
  return { event, version: '', value: renderValue(format, parts) }
}

/** 渲染成这个工具的条目；工具不支持这个事件时 undefined */
export function renderHook(tool: ToolId, hook: TeamHook): HookEntry | undefined {
  const { format, events } = TOOLS[tool].hooks
  const event = events[hook.event]
  if (event === undefined) return undefined
  const directory = shellQuote(hookDirectory(hook.name, hook.version))
  const command = `${markerOf(hook.name)}${tool === 'claude' ? ONLY_CLAUDE : ''}export RULEO_HOOK_DIR=${directory}; ${hook.command}`
  const matcher = hook.matcher?.[tool]
  return {
    event,
    version: hook.version,
    value: renderValue(format, { command, matcher, timeout: hook.timeout, event: hook.event }),
  }
}

interface EntryParts {
  command: string
  matcher: string | undefined
  timeout: number | undefined
  event: string
}

function renderValue(
  format: HookFormat,
  { command, matcher, timeout, event }: EntryParts,
): Record<string, unknown> {
  const seconds = timeout !== undefined && { timeout }
  const matching = matcher !== undefined && { matcher }
  const handler = { type: 'command', command, ...seconds }
  switch (format) {
    case 'nested': {
      return { ...matching, hooks: [handler] }
    }
    case 'cursor': {
      return { command, ...matching, ...seconds }
    }
    case 'copilot': {
      return {
        type: 'command',
        bash: command,
        ...matching,
        ...(timeout !== undefined && { timeoutSec: timeout }),
      }
    }
    case 'antigravity': {
      // 工具调用前后多一层 matcher，不写 matcher 时也是这个形状
      return event === 'PreToolUse' || event === 'PostToolUse'
        ? { matcher: matcher ?? '', hooks: [handler] }
        : handler
    }
  }
}

interface HookChange {
  name: string
  action: 'add' | 'current' | 'keep' | 'remove' | 'skip' | 'unapproved' | 'update'
}

export interface HookMerge {
  /** 改后的全文；undefined 表示没有文件、也没东西要写 */
  text: string | undefined
  changes: HookChange[]
  ledger: Record<string, HookRecord>
  /** 还有别的 worktree 在用，没有删的 */
  shared: string[]
}

export interface HookMergeInput {
  format: HookFormat
  /** 要写的：名字 → 条目 */
  entries: Map<string, HookEntry>
  /** 还没同意的：文件里有旧版本就留着，没有就不写 */
  held: Set<string>
  ledger: Record<string, HookRecord>
  /** 别的账本里同一个文件的记录：几个 worktree 共用主检出里的文件。isGone 的 worktree 已经删掉了，不算还在用 */
  others: { records: Record<string, HookRecord>; isGone: boolean }[]
  isForced: boolean
}

interface Found {
  event: string
  index: number
  hash: string
}

const WRITES = new Set<HookChange['action']>(['add', 'remove', 'update'])

export function mergeHooks(text: string | undefined, input: HookMergeInput): HookMerge {
  const editor = createEditor(text, input.format)
  const changes: HookChange[] = []
  const ledger: Record<string, HookRecord> = {}
  const shared: string[] = []
  const names = [...new Set([...input.entries.keys(), ...input.held, ...Object.keys(input.ledger)])]
  for (const name of names.toSorted(compareStrings)) {
    const found = editor.entryOf(name)
    const { action, record } = decideHook(name, found, input)
    if (action === 'shared') shared.push(name)
    if (action === undefined || action === 'shared') continue
    changes.push({ name, action })
    if (record !== undefined) ledger[name] = record
    if (WRITES.has(action)) editor.put(found, input.entries.get(name))
  }
  const isChanged = changes.some(({ action }) => WRITES.has(action))
  return { text: isChanged ? editor.text() : text, changes, ledger, shared }
}

interface HookDecision {
  /** shared：别的 worktree 还在用，不删；undefined：和 ruleo 无关，不用管 */
  action: HookChange['action'] | 'shared' | undefined
  /** 账本里记成什么；undefined 是不记 */
  record?: HookRecord
}

function decideHook(
  name: string,
  found: Found | undefined,
  { entries, held, ledger, others, isForced }: HookMergeInput,
): HookDecision {
  const record = ledger[name]
  if (held.has(name)) return { action: 'unapproved', record }
  const entry = entries.get(name)
  const siblings = others.filter(({ records }) => records[name] !== undefined)
  if (entry === undefined && siblings.some(({ isGone }) => !isGone)) return { action: 'shared' }
  // 别的 worktree 写进去的也是 ruleo 的：它更新过以后，这里记着的还是旧的
  const isSibling = siblings.some(({ records }) => records[name]?.hash === found?.hash)
  const recorded = isSibling ? found?.hash : record?.hash
  const wanted = entry && entryHash(entry.event, entry.value)
  const action = decide({ wanted, current: found?.hash, recorded }, isForced)
  if (entry === undefined || wanted === undefined) return { action }
  const isOwned = action !== 'keep' && action !== 'skip'
  return { action, record: isOwned ? { hash: wanted, version: entry.version } : record }
}

/** 改配置文件的文字：别的内容和注释不动 */
function createEditor(text: string | undefined, format: HookFormat) {
  const root = format === 'antigravity' ? 'ruleo' : 'hooks'
  const isVersioned = format === 'cursor' || format === 'copilot'
  let next = text ?? (isVersioned ? '{\n  "version": 1\n}\n' : '{}\n')
  // 读不出来的先报错，一个字都不改
  parseFile(next)
  const formattingOptions = detectFormatting(next)
  const edit = (path: (number | string)[], value: unknown, isArrayInsertion = false) => {
    next = applyEdits(next, modify(next, path, value, { formattingOptions, isArrayInsertion }))
  }
  const listOf = (event: string): unknown[] | undefined => {
    const group = parseFile(next)[root]
    const list = isRecord(group) ? group[event] : undefined
    // 形状不对的不猜，也不能换掉：那是使用者写的
    if (group !== undefined && !isRecord(group)) throw new McpParseError(`${root} 不是对象`)
    if (list !== undefined && !Array.isArray(list)) {
      throw new McpParseError(`${root}.${event} 不是数组`)
    }
    return list
  }
  const remove = ({ event, index }: Found) => {
    edit([root, event, index], undefined)
    if (listOf(event)?.length !== 0) return
    // 删空了的事件和分组也去掉
    edit([root, event], undefined)
    const group = parseFile(next)[root]
    if (isRecord(group) && Object.keys(group).length === 0) edit([root], undefined)
  }
  return {
    text: () => next,
    entryOf: (name: string) => findEntry(parseFile(next), root, name),
    /** 原来有的换成 entry，没有的加在末尾；entry 是 undefined 时删掉 */
    put(found: Found | undefined, entry: HookEntry | undefined) {
      if (found !== undefined && found.event === entry?.event) {
        edit([root, found.event, found.index], entry.value)
        return
      }
      if (found !== undefined) remove(found)
      if (entry === undefined) return
      const { event, value } = entry
      const list = listOf(event)
      if (list === undefined) edit([root, event], [value])
      else edit([root, event, list.length], value, true)
    },
  }
}

function entryHash(event: string, value: unknown): string {
  return hashOf(JSON.stringify([event, value]))
}

function parseFile(text: string): Record<string, unknown> {
  const errors: ParseError[] = []
  const parsed: unknown = parse(text, errors, { allowTrailingComma: true })
  if (errors.length > 0 || !isRecord(parsed)) {
    const reason = errors[0] === undefined ? '顶层不是对象' : printParseErrorCode(errors[0].error)
    throw new McpParseError(reason)
  }
  return parsed
}

/** 带着这个名字的标记的条目 */
function findEntry(file: Record<string, unknown>, root: string, name: string): Found | undefined {
  const group = file[root]
  if (!isRecord(group)) return undefined
  const marker = markerOf(name)
  for (const [event, list] of Object.entries(group)) {
    if (!Array.isArray(list)) continue
    const index = list.findIndex((item) => commandsOf(item).some((text) => text.startsWith(marker)))
    if (index !== -1) return { event, index, hash: entryHash(event, list[index]) }
  }
  return undefined
}

/** 一个条目里的命令：直接写着的，或者在里面一层 hooks 里 */
function commandsOf(item: unknown): string[] {
  if (!isRecord(item)) return []
  const nested: unknown[] = Array.isArray(item.hooks) ? item.hooks : []
  return [item.command, item.bash, ...nested.flatMap((handler) => commandsOf(handler))].filter(
    (command) => typeof command === 'string',
  )
}

/** ruleo 新建、又什么都没剩下的文件可以删掉 */
export function isEmptyHookFile(text: string): boolean {
  const parsed: unknown = parse(text)
  return isRecord(parsed) && Object.keys(parsed).every((key) => key === 'version')
}
