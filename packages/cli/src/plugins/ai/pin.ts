/**
 * `pnpm ruleo ai pin <版本>`：固定在团队仓库的某个分支、tag 或提交。
 * 只把克隆切过去、记进 config.json，不写工具的文件：和 init 一样，接下来用 status 看差别、pull 写进去。
 */

import type { pinArguments } from './index.ts'

import { readTeam } from './team.ts'
import { withLock } from './lock.ts'
import { toResult } from './report.ts'
import { writeConfig } from './state.ts'
import { defineRun } from '../../index.ts'
import { revisionOf, pinTeamRepository } from './git.ts'
import { onlyScope, describeScope, requireTeamRepository } from './scopes.ts'

export const run = defineRun<typeof pinArguments>((context) =>
  withLock(async () => {
    const { args, mode } = context
    const scope = await onlyScope(context.root, args.scope)
    const repository = requireTeamRepository(scope)
    const pin = await pinTeamRepository(repository, args.ref, () => readTeam(repository), context)
    const config = { ...scope.config, pin }
    await writeConfig(scope.location, config)
    const rev = await revisionOf(repository, context)
    const described = describeScope({ ...scope, config }, rev)
    return toResult({ action: 'pin', dryRun: false, scopes: [{ ...described, changes: [] }] }, mode)
  }),
)
