import type { checkArguments } from './index.ts'

import { runScript } from './script.ts'
import { defineRun } from '../../index.ts'

export const run = defineRun<typeof checkArguments>((context) =>
  runScript(context, 'depcheck', { hasWarnings: true }),
)
