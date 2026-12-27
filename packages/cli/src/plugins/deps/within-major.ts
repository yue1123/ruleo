/**
 * 最新版本跨了大版本的依赖，在现在的大版本里最新的是哪个。`pnpm outdated` 只给最新的一个；
 * 它的 `--compatible` 只认范围里写的（写死的版本查不到），几个包写了不同的大版本时又只留一个，所以用 `pnpm view` 查全部版本自己挑。
 */

import semver from 'semver'

import type { Requirements } from './manifest.ts'
import type { Published, ReleaseAge, PnpmContext } from './pnpm.ts'

import { withinMajor } from './ranges.ts'
import { compareStrings } from '../../index.ts'
import { nameMatcher } from './declarations.ts'
import { queryVersion, queryVersions, readReleaseAge } from './pnpm.ts'

/** 一个依赖里要查的几处：范围 → 现在的版本，只要比它新的 */
export interface Crossing {
  name: string
  floors: ReadonlyMap<string, string>
}

/** 依赖名 → 范围 → 能升到的版本。没有更新的不在里面 */
export type WithinMajor = ReadonlyMap<string, ReadonlyMap<string, Requirements>>

/** 同时查几个 */
const CONCURRENCY = 4
/** 废弃的版本跳过，往前找几个；都废弃了就不升 */
const MAX_DEPRECATED = 5
const MINUTE = 60_000

/** `failed` 是没查到的依赖名 */
export async function queryWithinMajor(
  crossing: readonly Crossing[],
  context: PnpmContext,
  report: (done: number, total: number) => void,
): Promise<{ found: WithinMajor; failed: string[] }> {
  const age = await readReleaseAge(context)
  const found = new Map<string, ReadonlyMap<string, Requirements>>()
  const failed: string[] = []
  const queue = [...crossing]
  let done = 0
  const work = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      const versions = await queryOne(item, age, context)
      if (versions === undefined) failed.push(item.name)
      else if (versions.size > 0) found.set(item.name, versions)
      done += 1
      report(done, crossing.length)
    }
  }
  report(done, crossing.length)
  await Promise.all(Array.from({ length: CONCURRENCY }, () => work()))
  return { found, failed: failed.toSorted(compareStrings) }
}

async function queryOne(
  { name, floors }: Crossing,
  age: ReleaseAge,
  context: PnpmContext,
): Promise<Map<string, Requirements> | undefined> {
  const published = await queryVersions(name, context)
  if (published === undefined) return undefined
  const found = new Map<string, Requirements>()
  for (const [range, floor] of floors) {
    const newest = await firstUsable(
      name,
      candidates(name, { range, floor, published, age }),
      context,
    )
    if (newest === undefined) return undefined
    if (newest !== 'none') found.set(range, newest)
  }
  return found
}

/** 第一个没有废弃的；查不到时 undefined */
async function firstUsable(
  name: string,
  versions: readonly string[],
  context: PnpmContext,
): Promise<Requirements | 'none' | undefined> {
  for (const version of versions.slice(0, MAX_DEPRECATED)) {
    const release = await queryVersion(name, version, context)
    if (release === undefined) return undefined
    if (!release.isDeprecated) return release.requirements
  }
  return 'none'
}

/** 不跨大版本、比现在新、发布得够久的，新的在前 */
function candidates(
  name: string,
  {
    range,
    floor,
    published: { versions, time },
    age,
  }: { range: string; floor: string; published: Published; age: ReleaseAge },
): string[] {
  const allowed = withinMajor(range)
  if (allowed === undefined) return []
  const newer = versions.filter(
    (version) => semver.satisfies(version, allowed) && semver.gt(version, floor),
  )
  return semver.rsort(
    newer.filter((version) => isOldEnough(time[version], age) || isExcluded(name, version, age)),
  )
}

/** 不知道什么时候发布的照样列：装的时候 pnpm 会再判断 */
function isOldEnough(time: string | undefined, { minutes }: ReleaseAge): boolean {
  const published = Date.parse(time ?? '')
  return Number.isNaN(published) || Date.now() - published >= minutes * MINUTE
}

/** minimumReleaseAgeExclude 的写法：`react`、`@ruleo/*`、`nx@21.6.5 || 21.6.6` */
function isExcluded(name: string, version: string, { excluded }: ReleaseAge): boolean {
  return excluded.some((written) => {
    const at = written.indexOf('@', 1)
    const pattern = at === -1 ? written : written.slice(0, at)
    const versions = at === -1 ? undefined : written.slice(at + 1).split('||')
    return (
      nameMatcher(pattern).test(name) &&
      (versions === undefined || versions.some((each) => each.trim() === version))
    )
  })
}
