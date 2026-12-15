/** `pnpm ruleo ai pull` */

import type { pullArguments } from './index.ts'

import { withLock } from './lock.ts'
import { defineRun } from '../../index.ts'
import { synchronize } from './synchronize.ts'
import { pullInBackground } from './background.ts'

export const run = defineRun<typeof pullArguments>((context) => {
  const { args } = context
  if (args.background === true) return pullInBackground(context, args.scope)
  const isDryRun = args['dry-run'] === true
  const pull = () =>
    synchronize(context, {
      action: 'pull',
      scope: args.scope,
      isForced: args.force === true,
      isDryRun,
    })
  return isDryRun ? pull() : withLock(pull)
})
