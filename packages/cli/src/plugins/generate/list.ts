/** `pnpm ruleo generate list`，也是只写 `pnpm ruleo generate` 时跑的那一条 */

import type { ListData } from './types.ts'
import type { listArguments } from './index.ts'

import { defineRun } from '../../index.ts'
import { withGenerators } from './repository.ts'
import { formatList, createStyle } from './report.ts'

export const run = defineRun<typeof listArguments>((context) =>
  withGenerators(context, ({ generators }, { description: source }) => {
    const data: ListData = { source, generators }
    return { ok: true, data, text: formatList(generators, source, createStyle(context.mode.color)) }
  }),
)
