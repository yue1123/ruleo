/** 改了这些版本以后合不合得来：读现在装的，交给 conflicts.ts 判断 */

import type { Project } from './project.ts'
import type { Requirements } from './manifest.ts'
import type { InstalledReader } from './installed.ts'
import type { Outdated, Available } from './updates.ts'
import type { Context, WorkspacePackage } from '../../index.ts'
import type { Scope, Conflicts, Installed } from './conflicts.ts'
import type { Place, Change, Update, Candidate } from './types.ts'

import { isMinor } from './updates.ts'
import { isPlaceOf } from './places.ts'
import { catalogOf } from './declarations.ts'
import { stringEntries } from './manifest.ts'
import { compareStrings } from '../../index.ts'
import { installedReader } from './installed.ts'
import { DEFAULT_CATALOG } from './workspace-file.ts'
import { versionIn, isWorkspaceSpecifier } from './ranges.ts'
import { findConflicts, findUnreadable } from './conflicts.ts'

type AssessContext = Pick<Context, 'log' | 'root'>

/**
 * 能升的全部列出来。有新的大版本、现在的大版本里也有新版的依赖有两条：不跨大版本的在前，大版本的在后
 */
export function assessAll(
  project: Project,
  { available, compatible }: Outdated,
  { log, root }: AssessContext,
): Update[] {
  // 两遍看的是同一个项目，同样的提醒只说一次
  const warned = new Set<string>()
  const context: AssessContext = {
    root,
    log: {
      ...log,
      warn: (message) => {
        if (!warned.has(message)) log.warn(message)
        warned.add(message)
      },
    },
  }
  const updates = assess(project, available, new Set(available.keys()), context)
  const listed = new Set(
    [...available].filter(([, { changes }]) => isMinor(changes)).map(([name]) => name),
  )
  if ([...compatible.keys()].every((name) => listed.has(name))) return updates
  const minor = assess(project, compatible, new Set(compatible.keys()), context)
  return [...minor.filter(({ name }) => !listed.has(name)), ...updates].toSorted((left, right) =>
    compareStrings(left.name, right.name),
  )
}

/** 看 `targets` 一起升有没有冲突，得出每个的状态 */
export function assess(
  project: Project,
  available: ReadonlyMap<string, Available>,
  targets: ReadonlySet<string>,
  { log, root }: AssessContext,
): Update[] {
  // 不在 targets 里的也要：冲突的那个能不能靠一起升解决，要看它的新版本
  const requirements = new Map(
    [...available].flatMap(([name, { latest, requirements: known }]) => {
      const found = known.get(latest)
      return found === undefined ? [] : [[name, found]]
    }),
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
      return { name, latest, status: isMinor(changes) ? 'compatible' : 'major', changes }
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

interface Changed {
  changes: readonly (Change | Place)[]
  /** 版本 → 它的要求：几处可能升到不同的版本 */
  requirements?: ReadonlyMap<string, Requirements>
}

/** 读现在装的版本，标出这次不改的。`missing` 是没装的，不在 scopes 里 */
function readInstalled(
  { manifest, packages, declarations }: Project,
  changed: ReadonlyMap<string, Changed>,
  read: InstalledReader,
): Installed & { missing: string[] } {
  const missing = new Set<string>()
  const visibleTo = (owner: WorkspacePackage): Scope => {
    // 自己写的排后面，盖过根目录的同名依赖：和 Node 找依赖的顺序一致
    const visible = [
      ...declarations.filter((declaration) => declaration.owner.dir === '.'),
      ...declarations.filter((declaration) => declaration.owner === owner),
    ]
    const scope = new Map<string, Requirements & { isHeld: boolean; next?: Requirements }>()
    for (const declaration of visible) {
      const { name, field, specifier } = declaration
      const found = read(declaration)
      if (found !== undefined) {
        const { changes = [], requirements } = changed.get(name) ?? {}
        const change = changes.find((each) => isPlaceOf(each, declaration))
        const next =
          change !== undefined && 'to' in change
            ? requirements?.get(versionIn(change.to) ?? '')
            : undefined
        scope.set(name, {
          ...found,
          isHeld: change === undefined,
          ...(next !== undefined && { next }),
        })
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
