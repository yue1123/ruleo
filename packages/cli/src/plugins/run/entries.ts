/** 仓库里能运行的脚本，以及命令行上的 `<包>`、`<脚本>` 对应哪一个 */

import path from 'node:path'

import type { ScriptEntry } from './search.ts'
import type { WorkspacePackage } from '../../index.ts'

import { UsageError } from '../../index.ts'

/** 顺序同 `workspace.packages()`：根目录第一，其余按目录排序 */
export function toEntries(packages: WorkspacePackage[]): ScriptEntry[] {
  return packages.flatMap(({ name, dir, path: directory, scripts, scriptInfo }) => {
    const owner = { name, dir, path: directory, isRoot: dir === '.' }
    return Object.entries(scripts).map(([script, command]) => {
      // 说明在列表里占一行：换行和连续的空白压成一个空格
      const description = scriptInfo[script]?.replaceAll(/\s+/gu, ' ').trim()
      return {
        package: owner,
        script,
        command,
        ...(description !== undefined && description !== '' && { description }),
      }
    })
  })
}

/**
 * `<包>` 可以写包名、相对仓库根目录的目录（`playground/vue`）、`.`（根目录），
 * 或去掉 `@scope/` 的短名（只有一个包叫这个名字时）
 */
export function findPackage(
  packages: WorkspacePackage[],
  input: string,
): WorkspacePackage | undefined {
  const directory = path.posix.normalize(input.replaceAll('\\', '/')).replace(/(?<=.)\/$/u, '')
  const byShortName = packages.filter((candidate) => shortName(candidate.name) === input)
  return (
    packages.find((candidate) => candidate.name === input) ??
    packages.find((candidate) => candidate.dir === directory) ??
    (byShortName.length === 1 ? byShortName[0] : undefined)
  )
}

/** 同 findPackage，找不到时报错，第一行是改法 */
export function resolvePackage(packages: WorkspacePackage[], input: string): WorkspacePackage {
  const found = findPackage(packages, input)
  if (found !== undefined) return found
  const candidates = packages.flatMap(({ name, dir }) => [name, dir, shortName(name)])
  throw new UsageError(
    `没有 ${input} 这个包${suggestion(input, candidates)}：写包名、相对仓库根目录的目录或 .，pnpm ruleo run --json 列出所有脚本。`,
    { code: 'RUN_UNKNOWN_PACKAGE' },
  )
}

/** 包里名为 script 的脚本，没有时报错 */
export function resolveEntry(owner: WorkspacePackage, script: string): ScriptEntry {
  const entry = toEntries([owner]).find((candidate) => candidate.script === script)
  if (entry !== undefined) return entry
  const names = Object.keys(owner.scripts)
  throw new UsageError(
    names.length === 0
      ? `${owner.name} 的 package.json 里没有脚本：换一个包，pnpm ruleo run --json 列出所有脚本。`
      : `${owner.name} 没有 ${script} 这个脚本${suggestion(script, names)}：可以运行的有 ${names.join('、')}。`,
    { code: 'RUN_UNKNOWN_SCRIPT' },
  )
}

/** `@ruleo/cli` → `cli` */
function shortName(name: string): string {
  return name.replace(/^@[^/]+\//u, '')
}

/**
 * 拼进报错里的「你是不是想写」，标准和内核的报错一样：编辑距离（相邻两个字母写反算一步）不超过长度的三分之一，
 * 或者唯一以它开头的。内核的函数不在插件 API 里，插件只能引用公开入口，所以照着另写一份
 */
function suggestion(input: string, candidates: string[]): string {
  const names = [...new Set(candidates)]
  let best: { name: string; distance: number } | undefined
  for (const name of names) {
    const distance = editDistance(input, name)
    const limit = Math.max(1, Math.floor(Math.max(input.length, name.length) / 3))
    if (distance <= limit && (best === undefined || distance < best.distance))
      best = { name, distance }
  }
  const prefixed = names.filter((name) => input.length >= 2 && name.startsWith(input))
  const similar = best?.name ?? (prefixed.length === 1 ? prefixed[0] : undefined)
  return similar === undefined ? '' : `，你是不是想写 ${similar}`
}

function editDistance(from: string, to: string): number {
  const source = [...from]
  const target = [...to]
  let beforePrevious: number[] = []
  let previous = Array.from({ length: target.length + 1 }, (_, index) => index)
  for (const [row, char] of source.entries()) {
    const current = [row + 1]
    for (const [column, other] of target.entries()) {
      const isSwapped = char === target[column - 1] && other === source[row - 1]
      current.push(
        Math.min(
          (previous[column] ?? 0) + (char === other ? 0 : 1),
          (current[column] ?? 0) + 1,
          (previous[column + 1] ?? 0) + 1,
          isSwapped ? (beforePrevious[column - 1] ?? 0) + 1 : Infinity,
        ),
      )
    }
    beforePrevious = previous
    previous = current
  }
  return previous.at(-1) ?? 0
}
