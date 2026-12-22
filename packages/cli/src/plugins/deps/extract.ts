/** 哪些依赖可以提取到默认的 catalog。纯函数 */

import type { Edit } from './files.ts'
import type { Project } from './project.ts'
import type { Candidate } from './types.ts'
import type { Declaration } from './declarations.ts'
import type { CatalogEntry } from './workspace-file.ts'

import { catalogOf } from './declarations.ts'
import { compareStrings } from '../../index.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'
import { highestRange, isRegistryRange } from './ranges.ts'

/** `users`：有几个包在用，包括已经写成 `catalog:` 的 */
export type CountedCandidate = Candidate & { users: number }

/**
 * 直接写了版本的依赖，按名字合在一起。只算 registry 上的版本范围，`workspace:`、git 地址这些不算；
 * 已经写成 `catalog:` 的包也算在用，但不用改；用别的 catalog（`catalog:vue2`）的是有意分开的，不算
 */
export function findCandidates({
  entries,
  declarations,
}: Pick<Project, 'declarations' | 'entries'>): CountedCandidate[] {
  const names = [...new Set(declarations.map(({ name }) => name))].toSorted(compareStrings)
  return names
    .map((name) => describeCandidate(name, declarations, entries))
    .filter((candidate) => candidate !== undefined)
}

function describeCandidate(
  name: string,
  declarations: readonly Declaration[],
  entries: readonly CatalogEntry[],
): CountedCandidate | undefined {
  const own = declarations.filter((declaration) => declaration.name === name)
  const direct = own.filter(({ specifier }) => isRegistryRange(specifier))
  if (direct.length === 0) return undefined
  const catalog = entries.find(
    (entry) => entry.name === name && entry.catalog === DEFAULT_CATALOG,
  )?.range
  const written = new Set(direct.map(({ specifier }) => specifier))
  if (catalog !== undefined) written.add(catalog)
  // catalog 里可能写着 git 地址之类比不出高低的：以它为准
  const isComparable = [...written].every((range) => isRegistryRange(range))
  const users = own.filter(
    ({ specifier }) => isRegistryRange(specifier) || catalogOf(specifier) === DEFAULT_CATALOG,
  )
  return {
    name,
    range: (isComparable ? highestRange([...written]) : catalog) ?? '',
    consistent: written.size === 1,
    ...(catalog !== undefined && { catalog }),
    uses: direct.map(({ field, owner, specifier }) => ({
      package: owner.name,
      dir: owner.dir,
      field,
      range: specifier,
    })),
    users: new Set(users.map(({ owner }) => owner.dir)).size,
  }
}

/** 两个以上的包在用的：只有一个包用的，提取了也没有共用的好处 */
export function extractable(candidates: readonly CountedCandidate[]): CountedCandidate[] {
  return candidates.filter(({ users }) => users > 1)
}

/** 提取一个依赖要改的地方：catalog 里写上版本，用到的包换成 `catalog:` */
export function extractionEdits({ name, range, catalog, uses }: Candidate): Edit[] {
  return [
    ...(catalog === range ? [] : [{ name, place: { catalog: DEFAULT_CATALOG }, value: range }]),
    ...uses.map(({ dir, field, package: owner }) => ({
      name,
      place: { package: owner, dir, field },
      value: 'catalog:',
    })),
  ]
}
