/**
 * `pnpm ruleo deps catalog`：把直接写在各包里的版本提取到 pnpm-workspace.yaml 的 catalog，包里换成 `catalog:`。
 * 版本不一致的默认不动：统一成一个版本会改变某些包装的版本，要写 `--highest` 或在终端里勾上。
 */

import type { Project } from './project.ts'
import type { catalogArguments } from './index.ts'
import type { CountedCandidate } from './extract.ts'
import type { Result, Context } from '../../index.ts'
import type { Candidate, CatalogData } from './types.ts'

import { applyEdits } from './files.ts'
import { defineRun } from '../../index.ts'
import { chooseNames } from './prompts.ts'
import { readProject } from './project.ts'
import { dependencyError } from './errors.ts'
import { matchNames } from './declarations.ts'
import { findUnifyConflicts } from './compatibility.ts'
import { painter, formatCatalog, describeRanges } from './report.ts'
import { extractable, findCandidates, extractionEdits } from './extract.ts'

type CatalogContext = Context<typeof catalogArguments>

export const run = defineRun<typeof catalogArguments>(async (context) => {
  const { args, mode, signal, terminal } = context
  if (args.names.length > 0 && args.all === true) {
    throw dependencyError('CONFLICTING_OPTIONS', '依赖名和 --all 只写一种：它们都是在说提取哪些。')
  }
  const project = await readProject(context)
  if (project.packages.length < 2) {
    throw dependencyError(
      'NOT_WORKSPACE',
      '在 pnpm monorepo 里用 ruleo deps catalog：这个项目只有一个包，没有要共用的版本。',
    )
  }
  const all = findCandidates(project)
  const shared = extractable(all)

  if (args.names.length > 0) {
    const names = matchNames(args.names, project)
    // 写明了名字的，只有一个包在用也提取
    const chosen = all.filter(({ name }) => names.has(name))
    const mixed = chosen.filter(({ consistent }) => !consistent)
    if (mixed.length > 0 && args.highest !== true) throw mismatch(mixed)
    return finish(context, project, chosen, shared)
  }
  if (args.all === true) {
    const chosen = shared.filter(({ consistent }) => args.highest === true || consistent)
    return finish(context, project, chosen, shared)
  }
  if (terminal === undefined || mode.json || mode.patch || shared.length === 0) {
    return finish(context, project, [], shared)
  }
  const chosen = await chooseNames(
    '提取哪些依赖到 catalog',
    [
      ...shared.filter(({ consistent }) => consistent),
      ...shared.filter(({ consistent }) => !consistent),
    ].map((candidate) => ({
      name: candidate.name,
      label: `${candidate.name}  ${describeRanges(candidate)}${candidate.consistent ? '' : '  版本不一致，会统一'}`,
      hint: `${String(candidate.users)} 个包`,
      selected: candidate.consistent,
    })),
    { terminal, signal },
  )
  if (chosen === undefined) return { ok: false, exitCode: 130 }
  return finish(
    context,
    project,
    shared.filter(({ name }) => chosen.has(name)),
    shared,
  )
})

async function finish(
  context: CatalogContext,
  project: Project,
  chosen: readonly CountedCandidate[],
  shared: readonly CountedCandidate[],
): Promise<Result> {
  const names = new Set(chosen.map(({ name }) => name))
  const extracted = chosen.map((candidate) => withoutUsers(candidate))
  const candidates = shared
    .filter(({ name }) => !names.has(name))
    .map((candidate) => withoutUsers(candidate))
  const data: CatalogData = { extracted, candidates }
  // 版本一致的，提取以后装的不变；统一版本是使用者要求的，有冲突只提醒、不拦
  const unified = extracted.filter(({ consistent }) => !consistent)
  for (const [name, reason] of findUnifyConflicts(project, unified, context.root)) {
    context.log.warn(`检查 ${name} 统一版本以后能不能用，有冲突：${reason}。`)
  }
  const patch = await applyEdits(
    context,
    extracted.flatMap((candidate) => extractionEdits(candidate)),
  )
  if (patch !== undefined) return { ok: true, data, patch }
  const text = formatCatalog(extracted, candidates, painter(context.mode.color))
  return { ok: true, data, text }
}

/** `users` 只用来挑选，不进 `--json` */
function withoutUsers({ users: _, ...candidate }: CountedCandidate): Candidate {
  return candidate
}

function mismatch(candidates: readonly Candidate[]): Error {
  const details = candidates.flatMap(({ name, uses, catalog, range }) => [
    `  ${name}，最高的是 ${range}`,
    ...(catalog === undefined ? [] : [`    ${catalog}  现在的 catalog`]),
    ...uses.map((use) => `    ${use.range}  ${use.package}`),
  ])
  return dependencyError(
    'VERSION_MISMATCH',
    `加上 --highest 统一成最高的版本，或先把各包的版本改成一样：${candidates.map(({ name }) => name).join('、')} 在各处写的版本不一样。\n${details.join('\n')}`,
  )
}
