/** pull 和 status：期望是团队仓库的内容。pull 先拉取再写，status 用上次拉下来的版本、只看不改 */

import type { Scope } from './tools.ts'
import type { AiContext } from './scopes.ts'
import type { Result } from '../../index.ts'
import type { ScopeReport } from './report.ts'

import { TOOLS } from './tools.ts'
import { toResult } from './report.ts'
import { apply, desiredOf } from './apply.ts'
import { readState, writeConfig } from './state.ts'
import { revisionOf, refreshTeamRepository } from './git.ts'
import { describeScope, connectedScopes, requireTeamRepository } from './scopes.ts'

interface SynchronizeOptions {
  action: 'pull' | 'status'
  scope: Scope | undefined
  isForced: boolean
  isDryRun: boolean
}

export async function synchronize(
  context: AiContext,
  { action, scope: onlyScope, isForced, isDryRun }: SynchronizeOptions,
): Promise<Result> {
  const { log } = context
  const scopes: ScopeReport[] = []
  const connected = await connectedScopes(context.root, onlyScope)
  for (const scope of connected) {
    const { location } = scope
    const repository = requireTeamRepository(scope)
    if (action === 'pull') {
      const warnings = await refreshTeamRepository(repository, scope.config.pin, context)
      for (const warning of warnings) log.warn(warning)
    }
    const rev = await revisionOf(repository, context)
    const description = describeScope(scope, rev)
    for (const tool of description.missingTools) {
      log.warn(`${TOOLS[tool].label} 没装（没有 ~/${TOOLS[tool].home}），跳过`)
    }
    const { desired, distribution } = await desiredOf(context, scope, description.tools)
    const state = await readState(location)
    // 升级前接入的没有记项目目录：补上，删掉这个 worktree 以后别的 worktree 才知道它不在了
    if (!isDryRun && location.scope === 'workspace' && scope.config.root === undefined) {
      await writeConfig(location, { ...scope.config, root: location.base })
    }
    const { changes } = await apply(context, location, { desired, state, rev, isForced, isDryRun })
    scopes.push({ ...description, ...distribution, changes })
  }
  return toResult({ action, dryRun: isDryRun, scopes }, context.mode)
}
