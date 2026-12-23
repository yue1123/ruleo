/**
 * `pnpm ruleo deps update`：写了名字就升这几个，`--minor` / `--all` 升一批，都没写时在终端里选。
 * 写了名字的，有一个不能升就全部不升并说明原因；一批里不能升的跳过。
 */

import type { Edit } from './files.ts'
import type { Project } from './project.ts'
import type { Outdated } from './updates.ts'
import type { updateArguments } from './index.ts'
import type { Update, UpdateData } from './types.ts'
import type { Result, Context } from '../../index.ts'

import { applyEdits } from './files.ts'
import { chooseNames } from './prompts.ts'
import { readProject } from './project.ts'
import { assess } from './compatibility.ts'
import { dependencyError } from './errors.ts'
import { matchNames } from './declarations.ts'
import { isMinor, findOutdated } from './updates.ts'
import { defineRun, ruleoCommand } from '../../index.ts'
import {
  painter,
  formatUpdated,
  describeManual,
  describePlaces,
  describeVersions,
} from './report.ts'

type UpdateContext = Context<typeof updateArguments>

export const run = defineRun<typeof updateArguments>(async (context) => {
  const { args, mode, terminal } = context
  const isBatch = args.minor === true || args.all === true
  if ([args.names.length > 0, args.minor === true, args.all === true].filter(Boolean).length > 1) {
    throw dependencyError(
      'CONFLICTING_OPTIONS',
      '依赖名、--minor、--all 只写一种：它们都是在说升级哪些。',
    )
  }
  // 先拦下再联网：没有终端可以选，查完了也没有用
  const canAsk = terminal !== undefined && !mode.json && !mode.patch
  if (!isBatch && !canAsk && args.names.length === 0) {
    throw dependencyError(
      'NAMES_REQUIRED',
      `写明升级哪些：${ruleoCommand()} deps update <依赖名…>，或 --minor（不跨大版本的）、--all（全部）。先用 ${ruleoCommand()} deps 看有哪些可以升。`,
    )
  }
  const project = await readProject(context)
  const named = args.names.length === 0 ? undefined : matchNames(args.names, project)
  const outdated = await findOutdated(project, context)

  if (named !== undefined) {
    const manual = outdated.manual.filter(({ name }) => named.has(name))
    const warnings = manual.flatMap((item) => describeManual(item))
    for (const warning of warnings) context.log.warn(warning)
    return updateNamed(context, project, outdated, named)
  }
  if (isBatch) {
    const targets = [...outdated.available].filter(
      ([, { latest, changes }]) => args.all === true || isMinor(changes, latest),
    )
    const updates = assess(project, outdated, new Set(targets.map(([name]) => name)), context)
    return finish(context, project, updates)
  }
  return updateChosen(context, project, outdated)
})

/** 升这几个，有一个会冲突就一个都不升 */
function updateNamed(
  context: UpdateContext,
  project: Project,
  outdated: Outdated,
  names: ReadonlySet<string>,
): Promise<Result> {
  const targets = new Set([...names].filter((name) => outdated.available.has(name)))
  const updates = assess(project, outdated, targets, context)
  const blocked = updates.filter(({ status }) => status === 'blocked')
  if (blocked.length > 0) {
    throw dependencyError(
      'BLOCKED',
      `去掉不能升的，或连同它要求的依赖一起写上：${blocked.map(({ name }) => name).join('、')} 升了会冲突，这次一个都没升。\n${blocked
        .map(({ name, latest, reason = '' }) => `  ${name} ${latest}：${reason}`)
        .join('\n')}`,
    )
  }
  return finish(context, project, updates)
}

/** 不能升的不放进列表；选出来的再判断一遍，只选了其中几个时冲突会不一样 */
async function updateChosen(
  context: UpdateContext,
  project: Project,
  outdated: Outdated,
): Promise<Result> {
  const { mode, terminal, signal } = context
  const all = assess(project, outdated, new Set(outdated.available.keys()), context)
  const available = all.filter(({ status }) => status !== 'blocked')
  if (terminal === undefined || available.length === 0) {
    // 剩下的都不能升，列出原因
    return finish(context, project, all)
  }
  const ordered = [
    ...available.filter(({ status }) => status === 'compatible'),
    ...available.filter(({ status }) => status === 'major'),
  ]
  const chosen = await chooseNames(
    '升级哪些依赖',
    ordered.map(({ name, status, changes }) => ({
      name,
      label: `${name}  ${describeVersions(changes, painter(mode.color))}${status === 'major' ? '  大版本' : ''}`,
      hint: describePlaces(changes),
      selected: status === 'compatible',
    })),
    { terminal, signal },
  )
  if (chosen === undefined) return { ok: false, exitCode: 130 }
  return updateNamed(context, project, outdated, chosen)
}

async function finish(
  context: UpdateContext,
  { packages }: Project,
  updates: readonly Update[],
): Promise<Result> {
  const updated = updates.filter(({ status }) => status !== 'blocked')
  const blocked = updates.filter(({ status }) => status === 'blocked')
  const edits: Edit[] = updated.flatMap(({ name, changes }) =>
    changes.map((change) => ({ name, place: change, value: change.to })),
  )
  const data: UpdateData = { updated, blocked }
  const patch = await applyEdits(context, edits)
  if (patch !== undefined) return { ok: true, data, patch }
  return {
    ok: true,
    data,
    text: formatUpdated(updated, blocked, {
      paint: painter(context.mode.color),
      isWorkspace: packages.length > 1,
    }),
  }
}
