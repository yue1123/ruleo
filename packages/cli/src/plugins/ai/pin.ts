/**
 * `pnpm ruleo ai pin <版本>`：固定在团队仓库的某个分支、tag 或提交。
 * 只把克隆切过去、记进 config.json，不写工具的文件：和 init 一样，接下来用 status 看差别、pull 写进去。
 */

import type { pinArguments } from './index.ts'

import { readTeam } from './team.ts'
import { withLock } from './lock.ts'
import { defineRun } from '../../index.ts'
import { settingsResult } from './report.ts'
import { pinTeamRepository } from './git.ts'
import { readState, writeConfig } from './state.ts'
import { onlyScope, rejectEmpty, requireTeamRepository } from './scopes.ts'

export const run = defineRun<typeof pinArguments>((context) => {
  rejectEmpty('团队仓库的分支、tag 或提交号', context.args.ref)
  return withLock(context, async () => {
    const { args, progress } = context
    const scope = await onlyScope(context.root, args.scope)
    const state = await readState(scope.location)
    const repository = requireTeamRepository(scope)
    const check = () => readTeam(repository)
    const pin = await progress('拉取团队仓库', () =>
      pinTeamRepository(repository, args.ref, check, context),
    )
    const config = { ...scope.config, pin }
    await writeConfig(scope.location, config)
    return settingsResult('pin', { ...scope, config }, state, context)
  })
})
