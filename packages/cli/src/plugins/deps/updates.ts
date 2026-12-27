/** 哪些依赖能升、怎么改：把 pnpm 查到的新版本和各处写的版本对上 */

import semver from 'semver'

import type { Project } from './project.ts'
import type { Context } from '../../index.ts'
import type { Requirements } from './manifest.ts'
import type { InstalledReader } from './installed.ts'
import type { Release, PnpmContext } from './pnpm.ts'
import type { Crossing, WithinMajor } from './within-major.ts'
import type { Place, Change, Manual, ManualPlace } from './types.ts'

import { isPlaceOf } from './places.ts'
import { queryOutdated } from './pnpm.ts'
import { catalogOf } from './declarations.ts'
import { compareStrings } from '../../index.ts'
import { installedReader } from './installed.ts'
import { queryWithinMajor } from './within-major.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'
import { raise, versionIn, isIndirect, isCompatible, isWorkspaceSpecifier } from './ranges.ts'

/** 一个改得了的依赖：升到哪个版本、改哪几处，还没看有没有冲突 */
export interface Available {
  /** 升到的版本；几处升到的不一样时是最高的那个 */
  latest: string
  /** 版本 → 它的要求。没查到的不在里面 */
  requirements: ReadonlyMap<string, Requirements>
  changes: Change[]
}

export interface Outdated {
  /** 升到最新版本，按名字排序 */
  available: Map<string, Available>
  /** 只升到现在的大版本里最新的，每一处各算各的，按名字排序。最新版本就不跨大版本的和 `available` 里一样 */
  compatible: Map<string, Available>
  manual: Manual[]
}

export async function findOutdated(
  project: Project,
  context: Pick<Context, 'log' | 'progress'> & PnpmContext,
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
  const crossing = findCrossing(project, releases, installedReader(context.root))
  if (crossing.length === 0) return planChanges(project, releases, new Map())
  const { found, failed } = await context.progress('正在查现在的大版本里有没有新版本', (report) =>
    queryWithinMajor(crossing, context, report),
  )
  if (failed.length > 0) {
    context.log.warn(
      `自己确认这些依赖在现在的大版本里有没有新版本：${failed.join('、')}，pnpm view 没有查到。`,
    )
  }
  return planChanges(project, releases, found)
}

/** 最新版本跨了大版本的那几处：还要看现在的大版本里有没有新版本，`pnpm outdated` 只给最新的 */
function findCrossing(
  project: Project,
  releases: ReadonlyMap<string, Release>,
  read: InstalledReader,
): Crossing[] {
  const crossing: Crossing[] = []
  for (const [name, { latest }] of releases) {
    if (project.overridden.has(name)) continue
    const floors = new Map<string, string>()
    for (const { place, range } of placesOf(name, project)) {
      const from = versionIn(range)
      if (from === undefined || !semver.lt(from, latest) || isCompatible(from, latest)) continue
      // 写的是 ^3.0.3、装的已经是 3.0.4：没有要升的。几个包装的不一样时按最低的算
      const installed = project.declarations
        .filter((declaration) => declaration.name === name && isPlaceOf(place, declaration))
        .map((declaration) => read(declaration)?.version ?? from)
      const known = floors.get(range)
      const floor = lowest(known === undefined ? installed : [...installed, known]) ?? from
      floors.set(range, semver.lt(floor, from) ? from : floor)
    }
    if (floors.size > 0) crossing.push({ name, floors })
  }
  return crossing
}

function lowest(versions: readonly string[]): string | undefined {
  return versions.toSorted((left, right) => semver.compare(left, right))[0]
}

/** 每个依赖要改哪几处。已经不低于新版本的不改；写法不认识的、特意留在旧版本的 catalog、overrides 固定了的放进 manual */
function planChanges(
  project: Project,
  releases: ReadonlyMap<string, Release>,
  within: WithinMajor,
): Outdated {
  const outdated: Outdated = { available: new Map(), compatible: new Map(), manual: [] }
  const sorted = [...releases].toSorted(([a], [b]) => compareStrings(a, b))
  for (const [name, release] of sorted) {
    const { latest, requirements } = release
    const known = new Map(requirements === undefined ? [] : [[latest, requirements]])
    const changes: Change[] = []
    const minor: Change[] = []
    const manual: ManualPlace[] = []
    const places = placesOf(name, project)
    const newest = semver.rsort(places.flatMap(({ range }) => versionIn(range) ?? []))[0]
    for (const { place, range } of places) {
      const from = versionIn(range)
      const to = raise(range, latest)
      const nearest = within.get(name)?.get(range)
      if (nearest !== undefined) {
        known.set(nearest.version, nearest)
        minor.push({ ...place, from: range, to: raise(range, nearest.version) ?? range })
      }
      if (from === undefined || to === undefined) {
        manual.push({ ...place, range, reason: 'unrecognized' })
      } else if (isSeparate(place, from, newest)) {
        manual.push({ ...place, range, reason: 'separate' })
      } else if (semver.lt(from, latest)) {
        if (project.overridden.has(name)) {
          manual.push({ ...place, range, reason: 'overridden' })
          continue
        }
        const change = { ...place, from: range, to }
        changes.push(change)
        if (isCompatible(from, latest)) minor.push(change)
      }
    }
    if (changes.length > 0) outdated.available.set(name, { latest, requirements: known, changes })
    const [highest] = semver.rsort(minor.flatMap(({ to }) => versionIn(to) ?? []))
    if (highest !== undefined) {
      outdated.compatible.set(name, { latest: highest, requirements: known, changes: minor })
    }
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
export function isMinor(changes: readonly Change[]): boolean {
  return changes.every(({ from, to }) => isCompatible(versionIn(from) ?? '', versionIn(to) ?? ''))
}
