/** `pnpm ruleo ai pull` */

import type { pullArguments } from './index.ts'

import { synchronize } from './actions.ts'
import { defineRun } from '../../index.ts'

export const run = defineRun<typeof pullArguments>((context) =>
  synchronize(context, 'pull', {
    isDryRun: context.args['dry-run'] === true,
    isForced: context.args.force === true,
  }),
)
