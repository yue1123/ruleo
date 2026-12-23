/** 这次要处理哪些范围、每个范围里哪些工具在用：各子命令共用 */

import path from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'

import type { Context } from '../../index.ts'
import type { ScopeReport } from './report.ts'
import type { Scope, ToolId } from './tools.ts'
import type { AiState, AiConfig, ScopeLocation } from './state.ts'

import { redact } from './redact.ts'
import { hookToolOf } from './ledger.ts'
import { AUTO_SYNC } from './hook-file.ts'
import { TOOLS, TOOL_IDS } from './tools.ts'
import { UsageError, ruleoCommand } from '../../index.ts'
import { locate, readConfig, teamRepositoryOf } from './state.ts'

/** 各子命令都用到的上下文 */
export type AiContext = Pick<
  Context,
  'env' | 'log' | 'mode' | 'progress' | 'root' | 'self' | 'signal' | 'terminal'
>

export interface ConnectedScope {
  location: ScopeLocation
  config: AiConfig
}

/**
 * 写了参数、值却是空的：多半是脚本里的变量没有值。空的路径解析出来就是当前目录，照着做会悄悄弄错
 * （init 把当前项目当成团队仓库接入，push 把当前目录下新建的规则和 skill 都算进要推的），所以报错。
 * `what` 是这个参数填什么，写进报错里
 */
export function rejectEmpty(what: string, value: string): void {
  if (value.trim() !== '') return
  throw new UsageError(`写上${what}，或去掉这个参数：现在是空的。`, { code: 'AI_EMPTY_OPTION' })
}

/** 机器上装了哪些工具：家目录里有它的目录 */
export function installedTools(): ToolId[] {
  return TOOL_IDS.filter((tool) => existsSync(path.join(homedir(), TOOLS[tool].home)))
}

/** 选中的工具，不管装没装：init 时写的 --tool（不写是全部），去掉单独卸载过的 */
export function selectedTools(config: AiConfig): ToolId[] {
  const excluded = new Set(config.excludedTools)
  return (config.tools ?? [...TOOL_IDS]).filter((tool) => !excluded.has(tool))
}

/** 这次要写的工具：选中的、并且装了的 */
export function activeTools(config: AiConfig): ToolId[] {
  const installed = new Set(installedTools())
  return selectedTools(config).filter((tool) => installed.has(tool))
}

/** 选中了、但机器上没装的。没写 --tool 就是「装了的都给」，没装的不用提 */
export function missingTools(config: AiConfig): ToolId[] {
  if (config.tools === undefined) return []
  const active = new Set(activeTools(config))
  return selectedTools(config).filter((tool) => !active.has(tool))
}

/** 打开了自动同步的工具；hook 不一定写进去了（配置提交进了 git、在 Windows 上），见 hasAutoSyncHook */
export function autoSyncTools(config: AiConfig): ToolId[] {
  const { autoSync } = config
  if (autoSync === undefined) return []
  return activeTools(config).filter((tool) => autoSync === 'all' || autoSync.includes(tool))
}

/** 账本里记着自动同步的 hook 写进了这个工具 */
function hasAutoSyncHook(scope: Scope, tool: ToolId, { hooks }: AiState): boolean {
  return Object.entries(hooks).some(
    ([file, records]) => records[AUTO_SYNC] !== undefined && hookToolOf(scope, file) === tool,
  )
}

/** `state` 是这个范围现在的账本：自动同步有没有生效看它，不看开关 */
export function describeScope(
  { location, config }: ConnectedScope,
  rev: string | undefined,
  state: AiState,
): Omit<ScopeReport, 'changes'> {
  const syncing = autoSyncTools(config)
  const isSyncing = (tool: ToolId) => hasAutoSyncHook(location.scope, tool, state)
  return {
    scope: location.scope,
    base: location.base,
    repo: redact(config.repo),
    rev,
    pin: config.pin,
    tools: activeTools(config),
    missingTools: missingTools(config),
    excludedTools: config.excludedTools ?? [],
    autoSync: syncing.filter((tool) => isSyncing(tool)),
    autoSyncInactive: syncing.filter((tool) => !isSyncing(tool)),
    roles: config.roles ?? [],
  }
}

/** 提示的命令里要不要写 --scope user */
function scopeFlag(scope: Scope): string {
  return scope === 'user' ? ' --scope user' : ''
}

/** 写了 --scope 就是它，否则是接入过的全部 */
export async function connectedScopes(
  root: string,
  scope: Scope | undefined,
): Promise<ConnectedScope[]> {
  const scopes: Scope[] = scope === undefined ? ['workspace', 'user'] : [scope]
  const found: ConnectedScope[] = []
  for (const candidate of scopes) {
    const location = locate(candidate, root)
    const config = await readConfig(location)
    if (config !== undefined) found.push({ location, config })
  }
  if (found.length === 0) {
    const scopeHint = scope === undefined ? '' : ` --scope ${scope}`
    throw new UsageError(
      `先接入团队仓库：${ruleoCommand()} ai init <git 地址或本地路径>${scopeHint}。`,
      {
        code: 'AI_NOT_INITIALIZED',
      },
    )
  }
  return found
}

/** 一次只能改一个范围的设置（固定版本）：两个都接入了时要写 --scope */
export async function onlyScope(root: string, scope: Scope | undefined): Promise<ConnectedScope> {
  const [first, second] = await connectedScopes(root, scope)
  if (first !== undefined && second === undefined) return first
  throw new UsageError(
    '写上 --scope workspace 或 --scope user：项目和家目录都接入了团队仓库，一次只改一个。',
    { code: 'AI_SCOPE_REQUIRED' },
  )
}

/** 团队仓库的克隆所在的目录；克隆不见了时报错 */
export function requireTeamRepository({ location, config }: ConnectedScope): string {
  const directory = teamRepositoryOf(location)
  // 只剩空目录时也算：没有 .git，git 会往上找到别的仓库
  if (existsSync(path.join(directory, '.git'))) return directory
  throw new UsageError(
    `重新接入：${ruleoCommand()} ai init ${redact(config.repo)} --force${scopeFlag(location.scope)}（团队仓库的克隆不见了：${directory}）。`,
    { code: 'AI_TEAM_REPO_MISSING' },
  )
}
