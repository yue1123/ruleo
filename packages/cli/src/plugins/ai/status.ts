/** `pnpm ruleo ai status`，也是只写 `pnpm ruleo ai` 时跑的那一条 */

import type { statusArguments } from './index.ts'

import { defineRun } from '../../index.ts'
import { synchronize } from './synchronize.ts'

export const run = defineRun<typeof statusArguments>((context) =>
  synchronize(context, {
    action: 'status',
    scope: context.args.scope,
    isForced: false,
    isDryRun: true,
  }),
)
