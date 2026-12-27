/** `pnpm ruleo deps list`，也是只写 `pnpm ruleo deps` 时跑的那一条。只读 */

import type { ListData } from './types.ts'

import { defineRun } from '../../index.ts'
import { readProject } from './project.ts'
import { findOutdated } from './updates.ts'
import { assessAll } from './compatibility.ts'
import { painter, formatList } from './report.ts'
import { extractable, findCandidates } from './extract.ts'

export const run = defineRun(async (context) => {
  const { mode } = context
  const project = await readProject(context)
  const outdated = await findOutdated(project, context)
  const updates = assessAll(project, outdated, context)
  const data: ListData = { updates, manual: outdated.manual, ignored: project.ignored }
  const repeated = extractable(findCandidates(project)).length
  return {
    ok: true,
    data,
    text: formatList(data, repeated, {
      paint: painter(mode.color),
      isWorkspace: project.packages.length > 1,
    }),
  }
})
