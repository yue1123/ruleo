import type { checkArguments } from './index.ts'

import { runScript } from './script.ts'
import { defineRun } from '../../index.ts'

/** 没有样式的包（纯 TS 的库）没有这个脚本，跳过 */
export const run = defineRun<typeof checkArguments>((context) =>
  runScript(context, 'lint:style', { hasWarnings: true }),
)
