import type { checkArguments } from './index.ts'

import { defineRun } from '../../index.ts'
import { runRootScript } from './script.ts'

/** Knip 要看所有包之间的引用，在根目录跑一次，不按包拆 */
export const run = defineRun<typeof checkArguments>((context) => runRootScript(context, 'knip'))
