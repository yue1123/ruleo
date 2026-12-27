/**
 * 一起升这些依赖，哪些会和别的包冲突。看两样：同一个包里装的依赖之间的 peerDependencies，和项目写的 Node 版本。
 * 纯函数：装的是什么、新版本要求什么都由调用方查好。
 */

import type { Requirements } from './manifest.ts'

import { isSatisfied, isUnreadable, isNodeCovered } from './ranges.ts'

/** 一个包能看到的依赖（自己写的，加上根目录写的）：名字 → 装的那个版本 */
export type Scope = ReadonlyMap<
  string,
  Requirements & {
    /** 这个包里写的那一处这次不改，装的版本不变 */
    isHeld?: boolean
    /** 这一处升到的版本；几处升到的不一样时才和 `latest` 不同，不写时就是 `latest` 里的 */
    next?: Requirements
  }
>

export interface Installed {
  scopes: Scope[]
  /** 根目录 package.json 的 engines.node */
  node?: string
}

/** 依赖名 → 为什么不能升 */
export type Conflicts = Map<string, string>

/**
 * `targets` 里的升到 `latest`，其余保持现在的版本。有冲突就让其中一个留在原来的版本，再看一遍，直到没有冲突：
 * 剩下的一起升是安全的。现在就已经对不上的不算，不是这次升级带来的
 */
export function findConflicts(
  { scopes, node }: Installed,
  latest: ReadonlyMap<string, Requirements>,
  targets: ReadonlySet<string>,
): Conflicts {
  const conflicts: Conflicts = new Map()
  for (const name of targets) {
    const next = nextVersions(name, scopes, latest).find(
      (each) => node !== undefined && each.node !== undefined && !isNodeCovered(each.node, node),
    )
    if (node === undefined || next?.node === undefined) continue
    const current = scopes.find((scope) => scope.has(name))?.get(name)
    if (current?.node !== undefined && !isNodeCovered(current.node, node)) continue
    conflicts.set(name, `${name} ${next.version} 要求 Node ${next.node}，项目支持的是 ${node}`)
  }

  /** 找到一处冲突就记下，返回 true；每次至少多一个留在原版本的，所以一定会停 */
  const hasHeldOne = (): boolean => {
    const raised = new Set([...targets].filter((name) => !conflicts.has(name)))
    for (const pair of peersAfter(scopes, latest, raised)) {
      const { scope, name, peer, range, dependent, present, next } = pair
      if (isSatisfied(next.version, range)) continue
      const before = scope.get(name)?.peers[peer]
      if (before !== undefined && !isSatisfied(present.version, before)) continue
      const requirement = `${name} ${dependent.version} 要求 ${peer} ${range}`
      if (pair.isPeerRaised) {
        conflicts.set(peer, requirement)
        return true
      }
      if (pair.isRaised) {
        const newer = latest.get(peer)
        const isFixable =
          !targets.has(peer) && newer !== undefined && isSatisfied(newer.version, range)
        conflicts.set(
          name,
          `${requirement}，${isFixable ? `要和 ${peer} 一起升` : `现在是 ${present.version}`}`,
        )
        return true
      }
    }
    return false
  }
  while (hasHeldOne());
  return conflicts
}

/**
 * 和这次升级有关、但写法看不懂的要求：当成满足放行了，要告诉使用者没有检查。`raised` 是最后真的要升的。
 * 两边都不升的不提：不是这次升级带来的
 */
export function findUnreadable(
  { scopes, node }: Installed,
  latest: ReadonlyMap<string, Requirements>,
  raised: ReadonlySet<string>,
): string[] {
  const found = new Set<string>()
  for (const name of raised) {
    for (const next of nextVersions(name, scopes, latest)) {
      if (node === undefined || next.node === undefined || !isUnreadable(next.node)) continue
      found.add(`${name} ${next.version} 对 Node 的要求写成了 ${JSON.stringify(next.node)}`)
    }
  }
  for (const pair of peersAfter(scopes, latest, raised)) {
    const { name, peer, range, dependent } = pair
    if (!isUnreadable(range) || !(pair.isRaised || pair.isPeerRaised)) continue
    found.add(`${name} ${dependent.version} 对 ${peer} 的要求写成了 ${JSON.stringify(range)}`)
  }
  return [...found]
}

/** 这个依赖在各处会升到哪几个版本 */
function nextVersions(
  name: string,
  scopes: readonly Scope[],
  latest: ReadonlyMap<string, Requirements>,
): Requirements[] {
  const raised = scopes.flatMap((scope) => {
    const found = scope.get(name)
    return found === undefined || found.isHeld === true ? [] : [found.next ?? latest.get(name)]
  })
  const known = (raised.length > 0 ? raised : [latest.get(name)]).filter(
    (each) => each !== undefined,
  )
  return [...new Set(known)]
}

/** 升完以后，同一个包里的一条 peerDependencies */
interface PeerPair {
  scope: Scope
  name: string
  /** 升完以后的 `name` */
  dependent: Requirements
  peer: string
  range: string
  /** 现在装的 `peer` */
  present: Requirements
  /** 升完以后的 `peer` */
  next: Requirements
  isRaised: boolean
  isPeerRaised: boolean
}

/**
 * `raised` 里的升到 `latest`、其余不动以后，每个包里两边都装了的 peerDependencies
 * @yields 一条要求，和它两边升级前后的版本
 */
function* peersAfter(
  scopes: readonly Scope[],
  latest: ReadonlyMap<string, Requirements>,
  raised: ReadonlySet<string>,
): Generator<PeerPair> {
  for (const scope of scopes) {
    const isRaised = (name: string): boolean => raised.has(name) && scope.get(name)?.isHeld !== true
    const after = (name: string, present: Requirements): Requirements =>
      (isRaised(name) ? (scope.get(name)?.next ?? latest.get(name)) : undefined) ?? present
    for (const [name, current] of scope) {
      const dependent = after(name, current)
      for (const [peer, range] of Object.entries(dependent.peers)) {
        const present = scope.get(peer)
        if (present === undefined) continue
        yield {
          scope,
          name,
          dependent,
          peer,
          range,
          present,
          next: after(peer, present),
          isRaised: isRaised(name),
          isPeerRaised: isRaised(peer),
        }
      }
    }
  }
}
