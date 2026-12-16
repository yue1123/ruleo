/**
 * 各工具的 MCP 配置文件：只增删改 ruleo 管的那几个条目，别的键、注释（JSONC）、TOML 里其他的段原样保留。
 *
 * 条目上不打标记，归属记在 ruleo 自己的账本里（名字 → 写进去时的哈希）：
 * - 文件里已有同名条目、账本里没有：不是 ruleo 写的，跳过（--force 才覆盖）
 * - 账本里有、文件里的和记下的不一样：你改过，保留（--force 才覆盖）
 * - 团队仓库里删了、文件里的还是 ruleo 写的那样：删掉
 *
 * JSON 用 jsonc-parser 的 modify 改：它会重排插入点所在的那一行，前一个条目整个写在一行里时会被展开成多行，其余不动。
 */

import { parse, modify, applyEdits } from 'jsonc-parser'

import type { Hashes, Decision } from './ledger.ts'
import type { Range, TableDefinition } from './toml.ts'

import { SERVERS } from './mcp.ts'
import { decide, hashOf, isWrite } from './ledger.ts'
import { isRecord, compareStrings } from '../../index.ts'
import { findTable, unclosedLine, isInlineTable } from './toml.ts'
import { parseObject, UnreadableError, detectFormatting } from './jsonc.ts'

/** 一个条目这次的结果 */
interface McpChange {
  name: string
  /** deferred：自动同步时不写，等使用者自己 pull */
  action: Decision | 'deferred'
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
    compareStrings,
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
    if (isWrite(action)) apply({ name, action })
  }
  return { changes, ledger }
}

/** JSON / JSONC 文件（`mcpServers` 下的条目） */
export function mergeJson(
  text: string | undefined,
  input: MergeInput<Record<string, unknown>>,
): McpMerge {
  let next = text ?? '{}\n'
  const { mcpServers: servers = {} } = parseObject(next)
  if (!isRecord(servers)) throw new UnreadableError('mcpServers 不是对象')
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
    throw new UnreadableError(`第 ${String(unclosed)} 行的括号或引号没有收尾`)
  }
  if (isInlineTable(lines, [SERVERS])) {
    throw new UnreadableError(`${SERVERS} 整个写成了一行，换成 [${SERVERS}.名字] 的写法`)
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
  return changes.some(({ action }) => isWrite(action))
}

function trimBlank(lines: string[]): string[] {
  let end = lines.length
  while (end > 0 && (lines[end - 1] ?? '').trim() === '') end -= 1
  return lines.slice(0, end)
}
