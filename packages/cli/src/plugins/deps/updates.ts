/** 哪些依赖能升、怎么改：把 pnpm 查到的新版本和各处写的版本对上 */

import semver from 'semver'

import type { Project } from './project.ts'
import type { Context } from '../../index.ts'
import type { Release, PnpmContext } from './pnpm.ts'
import type { Place, Change, Manual, ManualPlace } from './types.ts'

import { queryOutdated } from './pnpm.ts'
import { catalogOf } from './declarations.ts'
import { compareStrings } from '../../index.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'
import { raise, versionIn, isIndirect, isCompatible, isWorkspaceSpecifier } from './ranges.ts'

/** 一个改得了的依赖：升到哪个版本、改哪几处，还没看有没有冲突 */
interface Available extends Release {
  changes: Change[]
}

export interface Outdated {
  /** 按名字排序 */
  available: Map<string, Available>
  manual: Manual[]
}

export async function findOutdated(
  project: Project,
  context: Pick<Context, 'progress'> & PnpmContext,
): Promise<Outdated> {
  const { packages, declarations } = project
  const names = declarations
    .filter(({ specifier }) => !isWorkspaceSpecifier(specifier))
    .map(({ name }) => name)
  const releases = await context.progress('正在查新版本', (report) =>
    queryOutdated([...new Set(names)].toSorted(compareStrings), context, {
      isWorkspace: packages.length > 1,
      report,
    }),
  )
  return planChanges(project, releases)
}

/** 每个依赖要改哪几处。已经不低于新版本的不改；写法不认识的、特意留在旧版本的 catalog、overrides 固定了的放进 manual */
function planChanges(project: Project, releases: ReadonlyMap<string, Release>): Outdated {
  const outdated: Outdated = { available: new Map(), manual: [] }
  const sorted = [...releases].toSorted(([a], [b]) => compareStrings(a, b))
  for (const [name, release] of sorted) {
    const { latest } = release
    const changes: Change[] = []
    const manual: ManualPlace[] = []
    const places = placesOf(name, project)
    const newest = semver.rsort(places.flatMap(({ range }) => versionIn(range) ?? []))[0]
    for (const { place, range } of places) {
      const from = versionIn(range)
      const to = raise(range, latest)
      if (from === undefined || to === undefined) {
        manual.push({ ...place, range, reason: 'unrecognized' })
      } else if (isSeparate(place, from, newest)) {
        manual.push({ ...place, range, reason: 'separate' })
      } else if (semver.lt(from, latest)) {
        if (project.overridden.has(name)) manual.push({ ...place, range, reason: 'overridden' })
        else changes.push({ ...place, from: range, to })
      }
    }
    if (changes.length > 0) outdated.available.set(name, { ...release, changes })
    if (manual.length > 0) outdated.manual.push({ name, latest, places: manual })
  }
  return outdated
}

/**
 * 写了名字的 catalog，版本比别处低一个大版本（`catalogs.vue2` 和默认的 vue 3）：是特意分开的，不跟着升。
 * 别处没有更高的大版本时照常升：有的仓库只是用名字给依赖分类
 */
function isSeparate(place: Place, from: string, newest: string | undefined): boolean {
  if (newest === undefined || !('catalog' in place) || place.catalog === DEFAULT_CATALOG)
    return false
  return semver.lt(from, newest) && !isCompatible(from, newest)
}

/** 一个依赖的版本写在哪几处：有包在用的 catalog 条目，和直接写在 package.json 里的 */
function placesOf(
  name: string,
  { entries: written, declarations }: Pick<Project, 'declarations' | 'entries'>,
): { place: Place; range: string }[] {
  const own = declarations.filter((declaration) => declaration.name === name)
  const used = new Set(own.map(({ specifier }) => catalogOf(specifier)))
  const entries = written.filter((entry) => entry.name === name && used.has(entry.catalog))
  return [
    ...entries.map(({ catalog, range }) => ({ place: { catalog }, range })),
    ...own
      .filter(({ specifier }) => !isIndirect(specifier))
      .map(({ field, owner, specifier }) => ({
        place: { package: owner.name, dir: owner.dir, field },
        range: specifier,
      })),
  ]
}

/** 每一处都不跨大版本 */
export function isMinor(changes: readonly Change[], latest: string): boolean {
  return changes.every(({ from }) => isCompatible(versionIn(from) ?? latest, latest))
}
