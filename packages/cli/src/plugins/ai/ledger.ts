/**
 * 账本：按它判断一个条目是不是 ruleo 写的、要不要动；以及按工具拆开、合起来（只卸载或只装回一个工具时，只动它的那部分）。
 *
 * 账本不记每个文件属于哪些工具，由路径推出来：TOOLS 里每个工具的目录和配置文件都是固定的，
 * 所以升级前写下的账本也能拆。几个工具可以共用一个目录（Codex 和 Antigravity 的 .agents/skills/），一个文件就有几个主人。
 */

import path from 'node:path'

import type { Scope, ToolId } from './tools.ts'
import type { AiState, ScopeLocation } from './state.ts'

import { sha } from './files.ts'
import { TOOLS, TOOL_IDS, resourceDirectories } from './tools.ts'

/** 条目（MCP、hook）记在账本里的哈希 */
export function hashOf(content: string): string {
  return sha(content).slice(0, 16)
}

export type Decision = 'add' | 'current' | 'keep' | 'remove' | 'skip' | 'update'

export interface Hashes {
  wanted: string | undefined
  current: string | undefined
  recorded: string | undefined
}

/** 已有条目和期望、账本比较，决定每个名字怎么办（MCP 的 JSON、TOML 和 hook 共用） */
export function decide(
  hashes: Hashes & { wanted: string },
  isForced: boolean,
): Exclude<Decision, 'remove'>
export function decide(hashes: Hashes, isForced: boolean): Decision | undefined
export function decide(
  { wanted, current, recorded }: Hashes,
  isForced: boolean,
): Decision | undefined {
  if (wanted === undefined) {
    if (recorded === undefined || current === undefined) return undefined
    return current === recorded || isForced ? 'remove' : 'keep'
  }
  if (current === undefined) return 'add'
  if (current === wanted) return 'current'
  if (recorded === undefined) return isForced ? 'update' : 'skip'
  return current === recorded || isForced ? 'update' : 'keep'
}

/** 团队还在发的，账本里记成什么；undefined 是不记 */
export function ledgerHash(
  action: Decision,
  { next, recorded, isForced }: { next: string; recorded: string | undefined; isForced: boolean },
): string | undefined {
  // 你改过的：还记着 ruleo 上次写的，下次照样认得出是你改过
  if (action === 'keep' || action === 'skip') return recorded
  // 恰好一样、但账本里没有的不是 ruleo 写的：不记，以后也不更新、不删（--force 才认领）
  if (action === 'current' && recorded === undefined && !isForced) return undefined
  return next
}

/** 这个结果要不要改文件 */
export function isWrite(action: string): boolean {
  return ['add', 'update', 'remove'].includes(action)
}

/** 账本里的文件（hook 配置、规则和 skill 的副本、MCP 配置、AGENTS.md）属于哪些工具 */
export function ownersOf(location: ScopeLocation, file: string): ToolId[] {
  const { scope, base } = location
  const hookOwner = hookToolOf(scope, file)
  if (hookOwner !== undefined) return [hookOwner]
  return TOOL_IDS.filter((tool) => {
    const { rules, mcp } = TOOLS[tool]
    const rulesTarget = rules[scope]
    const files = [
      rulesTarget?.channel === 'agents-md' ? rulesTarget.file : undefined,
      mcp[scope]?.file,
    ]
    return (
      resourceDirectories(tool, scope).some((directory) =>
        file.startsWith(path.join(base, directory) + path.sep),
      ) || files.some((item) => item !== undefined && file === path.join(base, item))
    )
  })
}

/** 这个文件是哪个工具的 hook 配置：它可能在主检出里，不在落点下面，所以只看路径的末尾 */
export function hookToolOf(scope: Scope, file: string): ToolId | undefined {
  return TOOL_IDS.find((tool) => {
    const target = TOOLS[tool].hooks[scope].file
    return file.endsWith(path.sep + target.split('/').join(path.sep))
  })
}

/** 账本里记着的全部文件 */
export function ledgerFiles(state: AiState): string[] {
  return [
    ...new Set([
      ...Object.keys(state.files),
      ...Object.keys(state.mcp),
      ...Object.keys(state.hooks),
      ...state.blocks,
    ]),
  ]
}

/** 按文件拆成两份：`isTaken` 为真的一份，其余一份 */
export function splitLedger(
  state: AiState,
  isTaken: (file: string) => boolean,
): { taken: AiState; rest: AiState } {
  const pick = (isKept: (file: string) => boolean): AiState => {
    return {
      rev: state.rev,
      files: Object.fromEntries(Object.entries(state.files).filter(([file]) => isKept(file))),
      mcp: Object.fromEntries(Object.entries(state.mcp).filter(([file]) => isKept(file))),
      hooks: Object.fromEntries(Object.entries(state.hooks).filter(([file]) => isKept(file))),
      blocks: state.blocks.filter((file) => isKept(file)),
      created: state.created.filter((file) => isKept(file)),
    }
  }
  return { taken: pick(isTaken), rest: pick((file) => !isTaken(file)) }
}

function mergeByFile<Value>(
  first: Record<string, Record<string, Value>>,
  second: Record<string, Record<string, Value>>,
): Record<string, Record<string, Value>> {
  const files = Object.keys({ ...first, ...second })
  return Object.fromEntries(files.map((file) => [file, { ...first[file], ...second[file] }]))
}

/** 只要 hook 里叫这个名字的一条（自动同步的），其余的归 rest */
export function splitHook(state: AiState, name: string): { taken: AiState; rest: AiState } {
  const pick = (isKept: (hook: string) => boolean) =>
    Object.fromEntries(
      Object.entries(state.hooks)
        .map(
          ([file, records]) =>
            [
              file,
              Object.fromEntries(Object.entries(records).filter(([hook]) => isKept(hook))),
            ] as const,
        )
        .filter(([, records]) => Object.keys(records).length > 0),
    )
  const own = pick((hook) => hook === name)
  const others = pick((hook) => hook !== name)
  return {
    taken: {
      rev: state.rev,
      files: {},
      mcp: {},
      hooks: own,
      blocks: [],
      created: state.created.filter((file) => own[file] !== undefined),
    },
    rest: {
      ...state,
      hooks: others,
      created: state.created.filter(
        (file) => own[file] === undefined || others[file] !== undefined,
      ),
    },
  }
}

export function mergeLedgers(first: AiState, second: AiState): AiState {
  return {
    rev: second.rev ?? first.rev,
    files: { ...first.files, ...second.files },
    mcp: mergeByFile(first.mcp, second.mcp),
    hooks: mergeByFile(first.hooks, second.hooks),
    blocks: [...new Set([...first.blocks, ...second.blocks])],
    created: [...new Set([...first.created, ...second.created])],
  }
}
