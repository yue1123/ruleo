/** 改了这些版本以后合不合得来：读现在装的，交给 conflicts.ts 判断 */

import path from 'node:path'
import { readFileSync } from 'node:fs'

import type { Project } from './project.ts'
import type { Outdated } from './updates.ts'
import type { Requirements } from './manifest.ts'
import type { Declaration } from './declarations.ts'
import type { Place, Update, Candidate } from './types.ts'
import type { Context, WorkspacePackage } from '../../index.ts'
import type { Scope, Conflicts, Installed } from './conflicts.ts'

import { isMinor } from './updates.ts'
import { catalogOf } from './declarations.ts'
import { isWorkspaceSpecifier } from './ranges.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'
import { isRecord, compareStrings } from '../../index.ts'
import { stringEntries, requirementsOf } from './manifest.ts'
import { findConflicts, findUnreadable } from './conflicts.ts'

/** 看 `targets` 一起升有没有冲突，得出每个的状态 */
export function assess(
  project: Project,
  { available }: Outdated,
  targets: ReadonlySet<string>,
  { log, root }: Pick<Context, 'log' | 'root'>,
): Update[] {
  // 不在 targets 里的也要：冲突的那个能不能靠一起升解决，要看它的新版本
  const requirements = new Map(
    [...available].flatMap(([name, release]) =>
      release.requirements === undefined ? [] : [[name, release.requirements]],
    ),
  )
  const unknown = [...targets].filter((name) => !requirements.has(name))
  if (unknown.length > 0) {
    log.warn(
      `升级前自己确认这些依赖有没有冲突：${unknown.join('、')}，没查到新版本的 peerDependencies 和 engines。`,
    )
  }
  const { missing, ...installed } = readInstalled(project, available, installedReader(root))
  if (missing.length > 0) {
    log.warn(
      `先运行 pnpm install 再看有没有冲突：${missing.join('、')} 没有装，它们的 peerDependencies 没有检查。`,
    )
  }
  const conflicts = findConflicts(installed, requirements, targets)
  const raised = new Set([...targets].filter((name) => !conflicts.has(name)))
  const unreadable = findUnreadable(installed, requirements, raised)
  if (unreadable.length > 0) {
    log.warn(
      `升级前自己确认这些依赖兼不兼容，它们的版本要求写法认不出来，没有检查：${unreadable.join('；')}。`,
    )
  }
  return [...available]
    .filter(([name]) => targets.has(name))
    .map(([name, { latest, changes }]) => {
      const reason = conflicts.get(name)
      if (reason !== undefined) return { name, latest, status: 'blocked', reason, changes }
      return { name, latest, status: isMinor(changes, latest) ? 'compatible' : 'major', changes }
    })
}

/**
 * 把这些依赖在各处的版本统一成 `range`，会和哪些包冲突：依赖名 → 原因。
 * 统一以后装的，按现在就写着 `range` 的那个包装的算；没装的查不了，不在结果里
 */
export function findUnifyConflicts(
  project: Project,
  candidates: readonly Candidate[],
  root: string,
): Conflicts {
  const read = installedReader(root)
  const unified = new Map<string, Requirements>()
  const changed = new Map<string, { changes: Place[] }>()
  for (const { name, range, catalog, uses } of candidates) {
    const source = project.declarations.find(
      ({ name: other, specifier }) =>
        other === name &&
        (specifier === range || (catalog === range && catalogOf(specifier) === DEFAULT_CATALOG)),
    )
    const requirements = source && read(source)
    if (requirements === undefined) continue
    unified.set(name, requirements)
    // 已经写着 range 的，装的不变
    changed.set(name, {
      changes: [
        ...(catalog === undefined || catalog === range ? [] : [{ catalog: DEFAULT_CATALOG }]),
        ...uses.filter((use) => use.range !== range),
      ],
    })
  }
  if (unified.size === 0) return new Map()
  return findConflicts(readInstalled(project, changed, read), unified, new Set(unified.keys()))
}

type InstalledReader = (declaration: Declaration) => Requirements | undefined

/** 读一处写的依赖现在装的版本，同一个文件只读一次 */
function installedReader(root: string): InstalledReader {
  const cached = new Map<string, Requirements | undefined>()
  return ({ name, owner }) => {
    // 和 Node 一样往上找：nodeLinker 是 hoisted 时都装在根目录
    for (let directory = owner.path; ; directory = path.dirname(directory)) {
      const file = path.join(directory, 'node_modules', name, 'package.json')
      if (!cached.has(file)) cached.set(file, readRequirements(file))
      const found = cached.get(file)
      if (found !== undefined || directory === root || path.dirname(directory) === directory) {
        return found
      }
    }
  }
}

/** 读现在装的版本，标出这次不改的。`missing` 是没装的，不在 scopes 里 */
function readInstalled(
  { manifest, packages, declarations }: Project,
  changed: ReadonlyMap<string, { changes: readonly Place[] }>,
  read: InstalledReader,
): Installed & { missing: string[] } {
  const missing = new Set<string>()
  const visibleTo = (owner: WorkspacePackage): Scope => {
    // 自己写的排后面，盖过根目录的同名依赖：和 Node 找依赖的顺序一致
    const visible = [
      ...declarations.filter((declaration) => declaration.owner.dir === '.'),
      ...declarations.filter((declaration) => declaration.owner === owner),
    ]
    const scope = new Map<string, Requirements & { isHeld: boolean }>()
    for (const declaration of visible) {
      const { name, field, specifier } = declaration
      const found = read(declaration)
      if (found !== undefined) {
        scope.set(name, { ...found, isHeld: !isChanged(declaration, changed.get(name)?.changes) })
      } else if (field !== 'optionalDependencies' && !isWorkspaceSpecifier(specifier)) {
        // 可选依赖装不上是正常的（只支持别的系统）；仓库里的包不升级
        missing.add(name)
      }
    }
    return scope
  }
  const { node } = stringEntries(manifest.engines)
  const scopes = packages.map((owner) => visibleTo(owner))
  return {
    scopes,
    missing: [...missing].toSorted(compareStrings),
    ...(node !== undefined && { node }),
  }
}

/** 这一处的版本会不会改 */
function isChanged(
  { field, owner, specifier }: Declaration,
  changes: readonly Place[] = [],
): boolean {
  const catalog = catalogOf(specifier)
  return changes.some((change) =>
    'catalog' in change
      ? change.catalog === catalog
      : change.dir === owner.dir && change.field === field,
  )
}

function readRequirements(file: string): Requirements | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isRecord(manifest) || typeof manifest.version !== 'string') return undefined
    return requirementsOf(manifest, manifest.version)
  } catch {
    return undefined
  }
}
