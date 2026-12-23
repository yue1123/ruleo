import type { checkArguments } from './index.ts'

import { runScript } from './script.ts'
import { defineRun } from '../../index.ts'

/** 模板里 i18n 脚本写的是 x18n check；没用 i18n 的包没有这个脚本，跳过 */
export const run = defineRun<typeof checkArguments>((context) =>
  runScript(context, 'i18n', { hasWarnings: true }),
)
