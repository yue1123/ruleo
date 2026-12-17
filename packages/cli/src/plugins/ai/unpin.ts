/** `pnpm ruleo ai unpin`：解除固定，克隆回到默认分支；下次 pull 换成默认分支的内容 */

import type { unpinArguments } from './index.ts'

import { withLock } from './lock.ts'
import { defineRun } from '../../index.ts'
import { settingsResult } from './report.ts'
import { unpinTeamRepository } from './git.ts'
import { readState, writeConfig } from './state.ts'
import { onlyScope, requireTeamRepository } from './scopes.ts'

export const run = defineRun<typeof unpinArguments>((context) =>
  withLock(context, async () => {
    const { args, log, progress } = context
    const scope = await onlyScope(context.root, args.scope)
    const state = await readState(scope.location)
    const repository = requireTeamRepository(scope)
    const { warnings } = await progress('拉取团队仓库', () =>
      unpinTeamRepository(repository, context),
    )
    for (const warning of warnings) log.warn(warning)
    const config = { ...scope.config, pin: undefined }
    await writeConfig(scope.location, config)
    return settingsResult('unpin', { ...scope, config }, state, context)
  }),
)
