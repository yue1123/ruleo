/** `pnpm ruleo ai unpin`：解除固定，克隆回到默认分支；下次 pull 换成默认分支的内容 */

import type { unpinArguments } from './index.ts'

import { withLock } from './lock.ts'
import { toResult } from './report.ts'
import { writeConfig } from './state.ts'
import { defineRun } from '../../index.ts'
import { revisionOf, unpinTeamRepository } from './git.ts'
import { onlyScope, describeScope, requireTeamRepository } from './scopes.ts'

export const run = defineRun<typeof unpinArguments>((context) =>
  withLock(async () => {
    const { args, log, mode } = context
    const scope = await onlyScope(context.root, args.scope)
    const repository = requireTeamRepository(scope)
    const { warnings } = await unpinTeamRepository(repository, context)
    for (const warning of warnings) log.warn(warning)
    const config = { ...scope.config, pin: undefined }
    await writeConfig(scope.location, config)
    const rev = await revisionOf(repository, context)
    const described = describeScope({ ...scope, config }, rev)
    return toResult(
      { action: 'unpin', dryRun: false, scopes: [{ ...described, changes: [] }] },
      mode,
    )
  }),
)
