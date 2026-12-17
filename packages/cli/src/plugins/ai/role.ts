/**
 * `pnpm ruleo ai role [角色…]`：不写角色时列出有哪些、选了哪些；写了就换成这几个，--clear 一个都不选。
 * 只记进 config.json，下次 pull 按新的角色同步：不再属于你的、没改过的文件由 pull 按账本删掉。
 */

import type { ScopeReport } from './report.ts'
import type { roleArguments } from './index.ts'

import { readTeam } from './team.ts'
import { withLock } from './lock.ts'
import { revisionOf } from './git.ts'
import { toResult } from './report.ts'
import { readState, writeConfig } from './state.ts'
import { distribute, requireRoles } from './roles.ts'
import { defineRun, UsageError } from '../../index.ts'
import { onlyScope, describeScope, connectedScopes, requireTeamRepository } from './scopes.ts'

export const run = defineRun<typeof roleArguments>((context) => {
  const { args, mode, root } = context
  const roles = [...new Set(args.roles)]
  const isClearing = args.clear === true
  if (isClearing && roles.length > 0) {
    throw new UsageError('--clear 和角色名只写一个：--clear 是一个角色都不选。', {
      code: 'AI_ROLE_CONFLICT',
    })
  }
  const isChanging = isClearing || roles.length > 0
  const select = async () => {
    const targets = isChanging
      ? [await onlyScope(root, args.scope)]
      : await connectedScopes(root, args.scope)
    const scopes: ScopeReport[] = []
    for (const target of targets) {
      const repository = requireTeamRepository(target)
      const state = await readState(target.location)
      const team = await readTeam(repository)
      const config = isChanging
        ? { ...target.config, roles: isClearing ? undefined : roles }
        : target.config
      if (isChanging) {
        requireRoles(roles, team)
        await writeConfig(target.location, config)
      }
      const { availableRoles, shadowed } = distribute(team, config.roles ?? [])
      const rev = await revisionOf(repository, context)
      const described = describeScope({ ...target, config }, rev, state)
      scopes.push({ ...described, availableRoles, shadowed, changes: [] })
    }
    return toResult({ action: 'role', dryRun: !isChanging, scopes }, mode)
  }
  return isChanging ? withLock(context, select) : select()
})
