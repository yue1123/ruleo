/** `pnpm ruleo ai uninstall` */

import type { uninstallArguments } from './index.ts'

import { synchronize } from './actions.ts'
import { defineRun } from '../../index.ts'

export const run = defineRun<typeof uninstallArguments>((context) =>
  synchronize(context, 'uninstall', {
    isDryRun: context.args['dry-run'] === true,
    isForced: context.args.force === true,
  }),
)
