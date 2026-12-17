/** pull 和 status：期望是团队仓库的内容。pull 先拉取再写，status 用上次拉下来的版本、只看不改 */

import type { Scope } from './tools.ts'
import type { Desired } from './desired.ts'
import type { AiContext } from './scopes.ts'
import type { Result } from '../../index.ts'
import type { ScopeReport } from './report.ts'

import { TOOLS } from './tools.ts'
import { toResult } from './report.ts'
import { readState } from './state.ts'
import { recordSync } from './sync-log.ts'
import { apply, desiredOf } from './apply.ts'
import { revisionOf, refreshTeamRepository } from './git.ts'
import {
  activeTools,
  missingTools,
  describeScope,
  connectedScopes,
  requireTeamRepository,
} from './scopes.ts'

interface SynchronizeOptions {
  action: 'pull' | 'status'
  scope: Scope | undefined
  isForced: boolean
  isDryRun: boolean
  /** 自动同步，见 background.ts */
  isBackground?: boolean
}

export async function synchronize(
  context: AiContext,
  { action, scope: onlyScope, isForced, isDryRun, isBackground }: SynchronizeOptions,
): Promise<Result> {
  const { log, progress } = context
  const scopes: ScopeReport[] = []
  const connected = await connectedScopes(context.root, onlyScope)
  for (const scope of connected) {
    const { location, config } = scope
    const repository = requireTeamRepository(scope)
    let isFetched = false
    if (action === 'pull') {
      const { warnings, isFetched: isOk } = await progress('拉取团队仓库', () =>
        refreshTeamRepository(repository, config.pin, context),
      )
      for (const warning of warnings) log.warn(warning)
      isFetched = isOk
    }
    const rev = await revisionOf(repository, context)
    const state = await readState(location)
    const tools = activeTools(config)
    for (const tool of missingTools(config)) {
      log.warn(`${TOOLS[tool].label} 没装（没有 ~/${TOOLS[tool].home}），跳过`)
    }
    const { desired, distribution } = await desiredOf(context, scope, { tools, state })
    if (isBackground === true) holdLocalServers(desired)
    // 升级前接入的没有记项目目录：补上，删掉这个 worktree 以后别的 worktree 才知道它不在了
    const isRootMissing = location.scope === 'workspace' && config.root === undefined
    const { changes, state: written } = await apply(context, location, {
      config: isRootMissing ? { ...config, root: location.base } : undefined,
      desired,
      state,
      rev,
      isForced,
      isDryRun,
      isBackground,
    })
    if (!isDryRun) await recordSync(location, isFetched)
    scopes.push({ ...describeScope(scope, rev, written), ...distribution, changes })
  }
  return toResult({ action, dryRun: isDryRun, scopes }, context.mode)
}

/** 本地 MCP 服务是会在机器上执行的命令：自动同步不写新增的、改过的 */
function holdLocalServers({ mcp, heldServers }: Desired): void {
  for (const { servers } of mcp.values()) {
    for (const { name, transport } of servers) {
      if (transport === 'stdio') heldServers.add(name)
    }
  }
}
