/**
 * 账本按工具拆开、合起来：只卸载或只装回一个工具时，只动账本里它的那部分。
 *
 * 账本不记每个文件属于哪些工具，由路径推出来：TOOLS 里每个工具的目录和配置文件都是固定的，
 * 所以升级前写下的账本也能拆。几个工具可以共用一个目录（Codex 和 Antigravity 的 .agents/skills/），一个文件就有几个主人。
 */

import path from 'node:path'

import type { ToolId } from './tools.ts'
import type { AiState, ScopeLocation } from './state.ts'

import { TOOLS, TOOL_IDS } from './tools.ts'

/** 账本里的文件（规则和 skill 的副本、MCP 配置、AGENTS.md）属于哪些工具 */
export function ownersOf(location: ScopeLocation, file: string): ToolId[] {
  const { scope, base } = location
  return TOOL_IDS.filter((tool) => {
    const { rules, skills, mcp } = TOOLS[tool]
    const rulesTarget = rules[scope]
    const directories = [
      rulesTarget?.channel === 'directory' ? rulesTarget.directory : undefined,
      skills[scope],
    ]
    const files = [
      rulesTarget?.channel === 'agents-md' ? rulesTarget.file : undefined,
      mcp[scope]?.file,
    ]
    return (
      directories.some(
        (directory) =>
          directory !== undefined && file.startsWith(path.join(base, directory) + path.sep),
      ) || files.some((item) => item !== undefined && file === path.join(base, item))
    )
  })
}

/** 账本里记着的全部文件 */
export function ledgerFiles(state: AiState): string[] {
  return [...new Set([...Object.keys(state.files), ...Object.keys(state.mcp), ...state.blocks])]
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
      blocks: state.blocks.filter((file) => isKept(file)),
      created: state.created.filter((file) => isKept(file)),
    }
  }
  return { taken: pick(isTaken), rest: pick((file) => !isTaken(file)) }
}

export function mergeLedgers(first: AiState, second: AiState): AiState {
  return {
    rev: second.rev ?? first.rev,
    files: { ...first.files, ...second.files },
    mcp: { ...first.mcp, ...second.mcp },
    blocks: [...new Set([...first.blocks, ...second.blocks])],
    created: [...new Set([...first.created, ...second.created])],
  }
}
