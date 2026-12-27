/**
 * `pnpm ruleo deps update`：写了名字就升这几个，`--minor` / `--all` 升一批，都没写时在终端里选。
 * 默认升到最新版本，`--minor` 只升到现在的大版本里最新的，可以和名字一起写。
 * 写了名字的，有一个不能升就全部不升并说明原因；一批里不能升的跳过。
 */

import type { Edit } from './files.ts'
import type { Project } from './project.ts'
import type { updateArguments } from './index.ts'
import type { Update, UpdateData } from './types.ts'
import type { Result, Context } from '../../index.ts'
import type { Outdated, Available } from './updates.ts'

import { applyEdits } from './files.ts'
import { chooseNames } from './prompts.ts'
import { readProject } from './project.ts'
import { findOutdated } from './updates.ts'
import { dependencyError } from './errors.ts'
import { matchNames } from './declarations.ts'
import { assess, assessAll } from './compatibility.ts'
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
  if (args.all === true && (args.names.length > 0 || args.minor === true)) {
    throw dependencyError(
      'CONFLICTING_OPTIONS',
      '--all 单独写：它升级全部依赖、包括大版本。只升几个就写依赖名，不想跨大版本就写 --minor。',
    )
  }
  const isBatch = args.minor === true || args.all === true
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
  const available = args.minor === true ? outdated.compatible : outdated.available

  if (named !== undefined) {
    const manual = outdated.manual
      .filter(({ name }) => named.has(name))
      // 特意留在旧的大版本里的，不跨大版本时本来就不用手动改
      .map(({ places, ...item }) => ({
        ...item,
        places: places.filter(({ reason }) => args.minor !== true || reason !== 'separate'),
      }))
    const warnings = manual.flatMap((item) => describeManual(item))
    for (const warning of warnings) context.log.warn(warning)
    return updateNamed(context, project, available, { names: named, outdated })
  }
  if (isBatch) {
    const updates = assess(project, available, new Set(available.keys()), context)
    return finish(context, project, updates)
  }
  return updateChosen(context, project, outdated)
})

/** 升这几个，有一个会冲突就一个都不升 */
function updateNamed(
  context: UpdateContext,
  project: Project,
  available: ReadonlyMap<string, Available>,
  { names, outdated }: { names: ReadonlySet<string>; outdated: Outdated },
): Promise<Result> {
  const targets = new Set([...names].filter((name) => available.has(name)))
  const updates = assess(project, available, targets, context)
  const blocked = updates.filter(({ status }) => status === 'blocked')
  if (blocked.length > 0) {
    // 升到大版本会冲突，现在的大版本里还有新的可以升
    const others = blocked.filter(({ name, latest }) => {
      const nearest = outdated.compatible.get(name)
      return nearest !== undefined && nearest.latest !== latest
    })
    const hint =
      others.length === 0
        ? ''
        : `\n加上 --minor 只升到现在的大版本里最新的：${others.map(({ name }) => name).join('、')}。`
    throw dependencyError(
      'BLOCKED',
      `去掉不能升的，或连同它要求的依赖一起写上：${blocked.map(({ name }) => name).join('、')} 升了会冲突，这次一个都没升。\n${blocked
        .map(({ name, latest, reason = '' }) => `  ${name} ${latest}：${reason}`)
        .join('\n')}${hint}`,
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
  const all = assessAll(project, outdated, context)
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
    ordered.map(({ name, latest, status, changes }) => ({
      name: `${name}@${latest}`,
      label: `${name}  ${describeVersions(changes, painter(mode.color))}${status === 'major' ? '  大版本' : ''}`,
      hint: describePlaces(changes),
      selected: status === 'compatible',
    })),
    { terminal, signal },
  )
  if (chosen === undefined) return { ok: false, exitCode: 130 }
  // 两条都勾上时升到大版本
  const picked = new Map<string, Available>()
  for (const view of [outdated.compatible, outdated.available]) {
    for (const [name, item] of view) {
      if (chosen.has(`${name}@${item.latest}`)) picked.set(name, item)
    }
  }
  const names = new Set(picked.keys())
  return updateNamed(context, project, new Map([...outdated.available, ...picked]), {
    names,
    outdated,
  })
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
