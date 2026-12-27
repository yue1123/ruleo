/** 版本范围：换成新版本、比较高低 */

import semver from 'semver'

/** 认得的写法：`1.2.3` 前面可以有 ^、~、>=。别的（`>=1 <3`、`1.x`、`latest`）换成新版本要猜，不动 */
const SIMPLE = /^(?<operator>[\^~]|>=)?(?<version>\d+\.\d+\.\d+(?:[+-][\w.+-]+)?)$/u

/** 范围里写的版本；写法不认识时 undefined */
export function versionIn(range: string): string | undefined {
  return SIMPLE.exec(range)?.groups?.version
}

/** 换成 `version`，前面的符号不变；写法不认识时 undefined */
export function raise(range: string, version: string): string | undefined {
  const groups = SIMPLE.exec(range)?.groups
  return groups === undefined ? undefined : `${groups.operator ?? ''}${version}`
}

/** 从 `from` 升到 `to` 不跨大版本：0.x 的次版本、0.0.x 的修订号都算大版本，和 ^ 的规则一致 */
export function isCompatible(from: string, to: string): boolean {
  return semver.satisfies(to, `^${from}`)
}

/**
 * 不跨大版本时最远能升到哪：`~` 是特意只收修订号，照它的来；其余的（包括写死的版本）和 ^ 一样
 */
export function withinMajor(range: string): string | undefined {
  const groups = SIMPLE.exec(range)?.groups
  return groups === undefined
    ? undefined
    : `${groups.operator === '~' ? '~' : '^'}${groups.version ?? ''}`
}

/** 仓库里的包，不从外面装 */
export function isWorkspaceSpecifier(specifier: string): boolean {
  return specifier.startsWith('workspace:')
}

/** 版本不写在这里：在仓库里的包上，或在 catalog 里 */
export function isIndirect(specifier: string): boolean {
  return specifier.startsWith('catalog:') || isWorkspaceSpecifier(specifier)
}

/** 是不是从 registry 装的版本范围：`workspace:`、`catalog:`、`file:`、git 地址、dist-tag 都不是 */
export function isRegistryRange(range: string): boolean {
  return range !== '' && semver.validRange(range) !== null
}

/** 允许的最低版本最高的那个；一样高时取更宽的（^ 比 ~ 宽，~ 比固定版本宽） */
export function highestRange(ranges: readonly string[]): string | undefined {
  const width = (range: string): number =>
    range.startsWith('^') ? 2 : range.startsWith('~') ? 1 : 0
  return ranges.toSorted((left, right) => {
    const order = semver.compare(lowest(right), lowest(left))
    return order === 0 ? width(right) - width(left) : order
  })[0]
}

function lowest(range: string): string {
  return semver.minVersion(range)?.version ?? '0.0.0'
}

/**
 * 看不懂的版本要求（`^3 | ^4`、`latest`）。`workspace:`、`catalog:` 不算：只有仓库里自己的包这样写，
 * 要求的就是仓库里的版本，会跟着一起变
 */
export function isUnreadable(range: string): boolean {
  return semver.validRange(range) === null && !isIndirect(range)
}

/** 装的是 `version` 时满不满足 `range`；写法不认识的当成满足，不拿看不懂的东西拦人，由 findUnreadable 提醒 */
export function isSatisfied(version: string, range: string): boolean {
  if (semver.validRange(range) === null) return true
  // 范围里没写预发布时，semver 默认把所有预发布版本都当成不满足
  return semver.satisfies(version, range, { includePrerelease: true })
}

/** `supported` 里的每个 Node 版本都满足 `required` */
export function isNodeCovered(required: string, supported: string): boolean {
  if (semver.validRange(required) === null || semver.validRange(supported) === null) return true
  return semver.subset(supported, required)
}
