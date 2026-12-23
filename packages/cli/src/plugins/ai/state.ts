/**
 * ruleo ai 自己的数据，都在家目录的 `~/.ruleo/ai/` 下，不放进项目（照 teamai 的 ~/.teamai/）：
 *
 *   user/                          --scope user
 *   projects/<目录名>-<哈希>/       --scope workspace，每个项目一份，按项目根目录的绝对路径区分
 *     config.json                  接入的团队仓库、范围、选了哪些工具、单独卸载过哪些、选了哪些角色、固定在哪个版本
 *     state.json                   账本：写过哪些文件（哈希）、哪些 MCP 条目、哪些文件是 ruleo 新建的
 *     team-repo/                   团队仓库的克隆
 *     last-sync.json               上次拉取的时间，自动同步据此决定要不要再拉
 *     pushes.json                  推回过团队的内容，免得重复推
 *   auto-sync.sh、ruleo-path        自动同步的入口，和 ruleo 现在的位置
 *   auto-sync.log                  自动同步的日志
 *   lock                           会写文件的子命令同一时间只跑一个
 *   hooks/<名字>.<版本>/            团队 hook 的脚本，几个范围和 worktree 共用，版本由内容算出来
 *   approvals.json                 同意过的 hook 和会自动执行的 skill：团队仓库 → 名字 → 版本
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { rm, readdir, readFile } from 'node:fs/promises'

import type { Pin } from './git.ts'
import type { Scope, ToolId } from './tools.ts'

import { sha, writeJson, relativeInside } from './files.ts'
import { isRecord, UsageError, ruleoCommand } from '../../index.ts'

export interface AiConfig {
  version: 1
  scope: Scope
  /** workspace：项目根目录。判断这个项目还在不在；升级前接入的没有，pull 时补上 */
  root?: string
  /** 团队仓库：git 地址，或本地仓库的绝对路径 */
  repo: string
  /** init 时用 --tool 选的工具；undefined 表示机器上装了的都给 */
  tools?: ToolId[]
  /** 用 uninstall --tool 单独卸载过的：以后 pull 和 status 都跳过，install --tool 加回来 */
  excludedTools?: ToolId[]
  /** 选了哪些角色，先选的优先 */
  roles?: string[]
  /** 哪些工具会话开始时自动同步；all 是在用的全部（以后装的也算），不写是关着 */
  autoSync?: ToolId[] | 'all'
  /** 固定在团队仓库的哪个版本；不写时跟着默认分支 */
  pin?: Pin
}

export interface HookRecord {
  /** 条目的哈希 */
  hash: string
  /** 用的是脚本目录的哪个版本；自动同步的那一条没有脚本目录，是空的 */
  version: string
}

export interface AiState {
  /** 上次 pull 到的团队仓库提交 */
  rev?: string
  /** 写过的文件：绝对路径 → sha256 */
  files: Record<string, string>
  /** MCP：配置文件的绝对路径 → (条目名 → 哈希) */
  mcp: Record<string, Record<string, string>>
  /** hook：配置文件的绝对路径 → (hook 名 → 写进去的条目) */
  hooks: Record<string, Record<string, HookRecord>>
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

export function aiHome(): string {
  return path.join(homedir(), '.ruleo', 'ai')
}

export function locate(scope: Scope, root: string): ScopeLocation {
  if (scope === 'user') {
    return { scope, base: homedir(), directory: path.join(aiHome(), 'user') }
  }
  const digest = sha(root).slice(0, 12)
  const name = `${path.basename(root) || 'root'}-${digest}`
  return { scope, base: root, directory: path.join(aiHome(), 'projects', name) }
}

export function teamRepositoryOf(location: ScopeLocation): string {
  return path.join(location.directory, 'team-repo')
}

/** 给人看的、写进 --json 的路径：workspace 相对项目根目录，user 写成 ~/…；不在里面的（主检出里的文件）是绝对路径 */
export function displayPath(
  { scope, base }: Pick<ScopeLocation, 'base' | 'scope'>,
  file: string,
): string {
  const relative = relativeInside(base, file)
  if (relative === undefined) return file
  return scope === 'user' && base === homedir() ? `~/${relative}` : relative
}

/** 没有时 undefined；读不出来时报错，`advice(file)` 是改法 */
export async function readJson(
  file: string,
  advice: (file: string) => string,
): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(file, 'utf8'))
    if (isRecord(value)) return value
    throw new Error('顶层不是对象')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw new UsageError(`${advice(file)}（读不出来：${(error as Error).message}）。`, {
      code: 'AI_STATE_BROKEN',
      cause: error,
    })
  }
}

export async function readConfig(location: ScopeLocation): Promise<AiConfig | undefined> {
  const value = await readJson(
    path.join(location.directory, 'config.json'),
    (file) => `删掉 ${file}，再到用它的项目里重新运行 ${ruleoCommand()} ai init`,
  )
  return value as AiConfig | undefined
}

export async function writeConfig(location: ScopeLocation, config: AiConfig): Promise<void> {
  await writeJson(path.join(location.directory, 'config.json'), config)
}

export interface OtherScope {
  config: AiConfig
  state: AiState
  /** 项目目录已经不在了（删掉的 worktree）：不算还在用，但它写在主检出里的 hook 还留着，认得出是 ruleo 写的 */
  isGone: boolean
}

/** 除了这个范围以外、接入过的范围 */
export async function otherScopes(location: ScopeLocation): Promise<OtherScope[]> {
  const projects = path.join(aiHome(), 'projects')
  const names = existsSync(projects) ? await readdir(projects) : []
  const directories = [
    path.join(aiHome(), 'user'),
    ...names.map((name) => path.join(projects, name)),
  ]
  const scopes: OtherScope[] = []
  for (const directory of directories) {
    if (directory === location.directory) continue
    const other = { ...location, directory }
    const config = await readConfig(other)
    if (config === undefined) continue
    const isGone = config.root !== undefined && !existsSync(config.root)
    scopes.push({ config, state: await readState(other), isGone })
  }
  return scopes
}

export async function readState(location: ScopeLocation): Promise<AiState> {
  const value = (await readJson(
    path.join(location.directory, 'state.json'),
    (file) =>
      `删掉 ${file}，再到用它的项目里运行 ${ruleoCommand()} ai pull；以前写进去的不再算 ruleo 写的，确认自己没改过就加 --force 收回来`,
  )) as Partial<AiState> | undefined
  return {
    rev: value?.rev,
    files: value?.files ?? {},
    mcp: value?.mcp ?? {},
    hooks: value?.hooks ?? {},
    blocks: value?.blocks ?? [],
    created: value?.created ?? [],
  }
}

export async function writeState(location: ScopeLocation, state: AiState): Promise<void> {
  await writeJson(path.join(location.directory, 'state.json'), state)
}

export async function removeScope(location: ScopeLocation): Promise<void> {
  await rm(location.directory, { recursive: true, force: true })
}
