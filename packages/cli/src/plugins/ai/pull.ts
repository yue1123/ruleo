/** `pnpm ruleo ai pull` */

import type { pullArguments } from './index.ts'

import { defineRun } from '../../index.ts'
import { synchronize } from './synchronize.ts'

export const run = defineRun<typeof pullArguments>((context) =>
  synchronize(context, {
    action: 'pull',
    scope: context.args.scope,
    isForced: context.args.force === true,
    isDryRun: context.args['dry-run'] === true,
  }),
)
