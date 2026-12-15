/** `pnpm ruleo ai init <团队仓库>` */

import type { initArguments } from './index.ts'

import { initialize } from './actions.ts'
import { defineRun } from '../../index.ts'

export const run = defineRun<typeof initArguments>((context) => initialize(context))
