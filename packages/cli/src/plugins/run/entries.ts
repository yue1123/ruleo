/** 仓库里能运行的脚本，以及命令行上的 `<包>`、`<脚本>` 对应哪一个 */

import path from 'node:path'

import type { ScriptEntry } from './search.ts'
import type { WorkspacePackage } from '../../index.ts'

import { shortName } from './search.ts'
import { suggestion, UsageError, ruleoCommand } from '../../index.ts'

/**
 * 包管理器在安装、打包、发布时自动执行的脚本。`version`、`publish` 也会被自动执行，但常有人当普通脚本手动跑
 * （如 `"version": "changeset version"`），不算在内。
 * @see https://docs.npmjs.com/cli/using-npm/scripts#life-cycle-scripts
 */
const LIFECYCLE_HOOKS = new Set([
  'dependencies',
  'install',
  'postinstall',
  'postpack',
  'postpublish',
  'postversion',
  'preinstall',
  'prepack',
  'prepare',
  'prepublish',
  'prepublishOnly',
  'preversion',
])

/** 选择列表里的脚本：去掉由包管理器自动执行的，它们不用手动选（写全包和脚本时照样能运行） */
export function toPickerEntries(packages: WorkspacePackage[]): ScriptEntry[] {
  return packages.flatMap((owner) =>
    toEntries([owner]).filter(({ script }) => !isHook(script, owner.scripts)),
  )
}

/** `pre<脚本>`、`post<脚本>` 只在同一个包里有那个脚本时才是钩子：`preview` 不是 `view` 的钩子 */
function isHook(script: string, scripts: Record<string, string>): boolean {
  if (LIFECYCLE_HOOKS.has(script)) return true
  const target = /^(?:pre|post)(?<target>.+)$/u.exec(script)?.groups?.target
  return target !== undefined && Object.hasOwn(scripts, target)
}

/** 顺序同 `workspace.packages()`：根目录第一，其余按目录排序 */
export function toEntries(packages: WorkspacePackage[]): ScriptEntry[] {
  return packages.flatMap(({ name, dir, path: directory, manifest, scripts, scriptInfo }) => {
    const isUnnamed = name === dir && manifest.name !== name
    const owner = {
      name,
      dir,
      path: directory,
      isRoot: dir === '.',
      ...(isUnnamed && { isUnnamed }),
    }
    return Object.entries(scripts).map(([script, command]) => {
      const description = scriptInfo[script]
      return { package: owner, script, command, ...(description !== undefined && { description }) }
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
  // 空的路径规范化以后是 .：变量没有值时会悄悄选中根目录
  if (input.trim() === '') return undefined
  const directory = path.posix.normalize(input.replaceAll('\\', '/')).replace(/(?<=.)\/$/u, '')
  const byShortName = withShortName(packages, input)
  return (
    packages.find((candidate) => candidate.name === input) ??
    packages.find((candidate) => candidate.dir === directory) ??
    (byShortName.length === 1 ? byShortName[0] : undefined)
  )
}

function withShortName(packages: WorkspacePackage[], input: string): WorkspacePackage[] {
  return packages.filter((candidate) => shortName(candidate.name) === input)
}

/** 同 findPackage，找不到时报错，第一行是改法 */
export function resolvePackage(packages: WorkspacePackage[], input: string): WorkspacePackage {
  const found = findPackage(packages, input)
  if (found !== undefined) return found
  if (input.trim() === '') {
    throw new UsageError(
      `给 <包> 写上包名、相对仓库根目录的目录或 .：现在是空的，${ruleoCommand()} run --json 列出所有脚本。`,
      { code: 'RUN_UNKNOWN_PACKAGE' },
    )
  }
  const namesakes = withShortName(packages, input)
  if (namesakes.length > 1) {
    throw new UsageError(
      `把 ${input} 换成 ${namesakes.map(({ name }) => name).join('、')} 中的一个：这几个包去掉 scope 后同名。`,
      { code: 'RUN_AMBIGUOUS_PACKAGE' },
    )
  }
  const candidates = packages.flatMap(({ name, dir }) => [name, dir, shortName(name)])
  throw new UsageError(
    `没有 ${input} 这个包${suggestion(input, candidates)}：写包名、相对仓库根目录的目录或 .，${ruleoCommand()} run --json 列出所有脚本。`,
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
      ? `${owner.name} 的 package.json 里没有脚本：换一个包，${ruleoCommand()} run --json 列出所有脚本。`
      : `${owner.name} 没有 ${script} 这个脚本${suggestion(script, names)}：可以运行的有 ${names.join('、')}。`,
    { code: 'RUN_UNKNOWN_SCRIPT' },
  )
}
