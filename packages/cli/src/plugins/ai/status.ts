/** `pnpm ruleo ai status`，也是只写 `pnpm ruleo ai` 时跑的那一条 */

import type { statusArguments } from './index.ts'

import { synchronize } from './actions.ts'
import { defineRun } from '../../index.ts'

export const run = defineRun<typeof statusArguments>((context) =>
  synchronize(context, 'status', { isDryRun: true, isForced: false }),
)
