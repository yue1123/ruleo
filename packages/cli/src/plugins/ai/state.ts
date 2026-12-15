/**
 * ruleo ai 自己的数据，都在家目录的 `~/.ruleo/ai/` 下，不放进项目（照 teamai 的 ~/.teamai/）：
 *
 *   user/                          --scope user
 *   projects/<目录名>-<哈希>/       --scope workspace，每个项目一份，按项目根目录的绝对路径区分
 *     config.json                  接入的团队仓库、范围、选了哪些工具、单独卸载过哪些、选了哪些角色、固定在哪个版本
 *     state.json                   账本：写过哪些文件（哈希）、哪些 MCP 条目、哪些文件是 ruleo 新建的
 *     team-repo/                   团队仓库的克隆
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { rm, mkdir, readFile, writeFile } from 'node:fs/promises'

import type { Pin } from './git.ts'
import type { Scope, ToolId } from './tools.ts'

import { UsageError } from '../../index.ts'

export interface AiConfig {
  version: 1
  scope: Scope
  /** 团队仓库：git 地址，或本地仓库的绝对路径 */
  repo: string
  /** init 时用 --tool 选的工具；undefined 表示机器上装了的都给 */
  tools?: ToolId[]
  /** 用 uninstall --tool 单独卸载过的：以后 pull 和 status 都跳过，install --tool 加回来 */
  excludedTools?: ToolId[]
  /** 选了哪些角色，先选的优先 */
  roles?: string[]
  /** 固定在团队仓库的哪个版本；不写时跟着默认分支 */
  pin?: Pin
}

export interface AiState {
  /** 上次 pull 到的团队仓库提交 */
  rev?: string
  /** 写过的文件：绝对路径 → sha256 */
  files: Record<string, string>
  /** MCP：配置文件的绝对路径 → (条目名 → 哈希) */
  mcp: Record<string, Record<string, string>>
  /** 写过规则区域的文件（AGENTS.md） */
  blocks: string[]
  /** ruleo 新建的文件（AGENTS.md、MCP 配置）：内容删光以后连文件一起删 */
  created: string[]
}

export interface ScopeLocation {
  scope: Scope
  /** 写进去的位置相对谁：workspace 是项目根目录，user 是家目录 */
  base: string
  /** ruleo 存这个范围的配置、账本和克隆的目录 */
  directory: string
}

function aiHome(): string {
  return path.join(homedir(), '.ruleo', 'ai')
}

export function locate(scope: Scope, root: string): ScopeLocation {
  if (scope === 'user') {
    return { scope, base: homedir(), directory: path.join(aiHome(), 'user') }
  }
  const digest = createHash('sha256').update(root).digest('hex').slice(0, 12)
  const name = `${path.basename(root) || 'root'}-${digest}`
  return { scope, base: root, directory: path.join(aiHome(), 'projects', name) }
}

export function teamRepositoryOf(location: ScopeLocation): string {
  return path.join(location.directory, 'team-repo')
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw new UsageError(
      `删掉 ${file} 后重新运行 pnpm ruleo ai init：这个文件读不出来（${(error as Error).message}）。`,
      { code: 'AI_STATE_BROKEN', cause: error },
    )
  }
}

export async function readConfig(location: ScopeLocation): Promise<AiConfig | undefined> {
  const value = await readJson(path.join(location.directory, 'config.json'))
  return value === undefined ? undefined : (value as AiConfig)
}

async function writeJson(location: ScopeLocation, name: string, value: unknown): Promise<void> {
  await mkdir(location.directory, { recursive: true })
  await writeFile(path.join(location.directory, name), `${JSON.stringify(value, undefined, 2)}\n`)
}

export async function writeConfig(location: ScopeLocation, config: AiConfig): Promise<void> {
  await writeJson(location, 'config.json', config)
}

export async function readState(location: ScopeLocation): Promise<AiState> {
  const value = (await readJson(path.join(location.directory, 'state.json'))) as
    Partial<AiState> | undefined
  return {
    rev: value?.rev,
    files: value?.files ?? {},
    mcp: value?.mcp ?? {},
    blocks: value?.blocks ?? [],
    created: value?.created ?? [],
  }
}

export async function writeState(location: ScopeLocation, state: AiState): Promise<void> {
  await writeJson(location, 'state.json', state)
}

export async function removeScope(location: ScopeLocation): Promise<void> {
  await rm(location.directory, { recursive: true, force: true })
}
