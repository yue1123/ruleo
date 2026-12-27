/** 各个包和 catalog 里写了哪些依赖 */

import type { Project } from './project.ts'
import type { DependencyField } from './types.ts'
import type { WorkspacePackage } from '../../index.ts'

import { suggestion } from '../../index.ts'
import { stringEntries } from './manifest.ts'
import { dependencyError } from './errors.ts'
import { DEPENDENCY_FIELDS } from './types.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'

/** package.json 里的一条依赖 */
export interface Declaration {
  name: string
  /** 原样，可能是 `catalog:`、`workspace:*` */
  specifier: string
  field: DependencyField
  owner: WorkspacePackage
}

export function declarationsOf(packages: readonly WorkspacePackage[]): Declaration[] {
  return packages.flatMap((owner) =>
    DEPENDENCY_FIELDS.flatMap((field) => {
      const written = Object.entries(stringEntries(owner.manifest[field]))
      return written.map(([name, specifier]) => ({ name, specifier, field, owner }))
    }),
  )
}

/** `catalog:` 是默认的，`catalog:vue2` 是 vue2；不是 catalog 时 undefined */
export function catalogOf(specifier: string): string | undefined {
  if (!specifier.startsWith('catalog:')) return undefined
  return specifier.slice('catalog:'.length).trim() || DEFAULT_CATALOG
}

/** 可以带 * 的依赖名。Node 22 还没有 RegExp.escape */
export function nameMatcher(pattern: string): RegExp {
  const parts = pattern
    .split('*')
    .map((part) => part.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`))
  return new RegExp(`^${parts.join('.*')}$`, 'u')
}

/** 命令行上写的名字（可以带 *）对应包里和 catalog 里的哪些依赖；一个都对不上时报错 */
export function matchNames(
  patterns: readonly string[],
  { entries, declarations }: Pick<Project, 'declarations' | 'entries'>,
): Set<string> {
  const known = new Set([...declarations, ...entries].map(({ name }) => name))
  const matched = new Set<string>()
  for (const pattern of patterns) {
    const expression = nameMatcher(pattern)
    const found = [...known].filter((name) => expression.test(name))
    if (found.length === 0) {
      throw dependencyError(
        'UNKNOWN_DEPENDENCY',
        `检查依赖名 ${pattern}：仓库里没有哪个包写了它${suggestion(pattern, known)}。`,
      )
    }
    for (const name of found) matched.add(name)
  }
  return matched
}
