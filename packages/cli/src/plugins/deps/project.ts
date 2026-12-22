/** 仓库里写了哪些依赖，和 pnpm 对它们的设置 */

import type { Declaration } from './declarations.ts'
import type { CatalogEntry } from './workspace-file.ts'
import type { Context, WorkspacePackage } from '../../index.ts'

import { declarationsOf } from './declarations.ts'
import { isRecord, compareStrings } from '../../index.ts'
import { ignoredIn, overriddenIn, readWorkspaceFile } from './workspace-file.ts'

export interface Project {
  packages: WorkspacePackage[]
  /** 根目录的 package.json */
  manifest: Record<string, unknown>
  declarations: Declaration[]
  /** pnpm-workspace.yaml 里的 catalog */
  entries: CatalogEntry[]
  /** updateConfig.ignoreDependencies，按名字排序 */
  ignored: string[]
  /** overrides 固定了版本的 */
  overridden: ReadonlySet<string>
}

/** pnpm 的设置可以写在 pnpm-workspace.yaml 或根目录 package.json 的 pnpm 里，两处合在一起 */
export async function readProject({
  root,
  workspace,
}: Pick<Context, 'root' | 'workspace'>): Promise<Project> {
  const packages = await workspace.packages()
  const manifest = packages.find(({ dir }) => dir === '.')?.manifest ?? {}
  const { pnpm, resolutions } = manifest
  const file = readWorkspaceFile(root)
  const ignored = new Set([...file.ignored, ...ignoredIn(pnpm)])
  return {
    packages,
    manifest,
    declarations: declarationsOf(packages),
    entries: file.entries,
    ignored: [...ignored].toSorted(compareStrings),
    overridden: new Set([
      ...file.overridden,
      ...overriddenIn(isRecord(pnpm) ? pnpm.overrides : undefined),
      ...overriddenIn(resolutions),
    ]),
  }
}
