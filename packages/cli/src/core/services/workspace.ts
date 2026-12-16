/**
 * 仓库里有哪些包。自己读 pnpm-workspace.yaml 的 packages 再按 glob 找目录，不起子进程
 * （实测 15 个包：自己读 0.4ms，`turbo query` 44ms，`pnpm ls` 144ms），也不要求项目装了 turbo。
 *
 * 只认 packages 最常见的两种写法（每行一个 `- 路径`、写在一行里的 `[a, b]`）；
 * 认不出时不猜，改用 `pnpm ls` 列出来，结果仍然是对的，只是慢一些。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { globSync, existsSync, readFileSync } from 'node:fs'

import type { Config } from '../../api/plugin.ts'
import type { Affected, Framework, Workspace, WorkspacePackage } from '../../api/context.ts'

import { findAffected } from './affected.ts'
import { cliError, errorMessage } from '../errors.ts'

const WORKSPACE_FILE = 'pnpm-workspace.yaml'
const MANIFEST = 'package.json'
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const
const FRAMEWORKS: readonly Framework[] = ['vue', 'react']
/** 认框架只看这两处，原因见 WorkspacePackage.framework */
const RUNTIME_FIELDS = ['dependencies', 'peerDependencies'] as const

/** ruleo.config.ts 里和包有关的设置 */
type Settings = Pick<Config, 'scriptInfo'>

/** 第一次调用才读，之后都用同一份结果：同一次运行里几条子命令共用 */
export function createWorkspace(root: string, settings: Settings = {}): Workspace {
  let cached: Promise<Described> | undefined
  const described = (): Promise<Described> => {
    cached ??= describedPackages(root, settings)
    return cached
  }
  const packages = async (): Promise<WorkspacePackage[]> => {
    const { packages: found } = await described()
    return found
  }
  let affected: Promise<Affected> | undefined
  const computeAffected = async (): Promise<Affected> => findAffected(root, await packages())
  return {
    packages,
    packageOf: async (file) => findPackage(root, await packages(), file),
    affected: () => {
      affected ??= computeAffected()
      return affected
    },
    scriptInfoProblems: async () => {
      const { problems } = await described()
      return problems
    },
  }
}

/** 文件所在的包：目录最深的那个；不属于任何子包的归根目录 */
export function findPackage(
  root: string,
  packages: WorkspacePackage[],
  file: string,
): WorkspacePackage | undefined {
  const relative = toPosix(path.relative(root, path.resolve(root, file)))
  if (relative === '..' || relative.startsWith('../') || path.isAbsolute(relative)) return undefined
  let found: WorkspacePackage | undefined
  for (const candidate of packages) {
    const isInside =
      candidate.dir === '.' ||
      relative === candidate.dir ||
      relative.startsWith(`${candidate.dir}/`)
    if (isInside && (found === undefined || candidate.dir.length > found.dir.length)) {
      found = candidate
    }
  }
  return found
}

interface Described {
  packages: WorkspacePackage[]
  problems: string[]
}

async function describedPackages(root: string, settings: Settings): Promise<Described> {
  return withScriptInfo(await listPackages(root), settings)
}

/** 包的信息里不用读配置的部分 */
type Listed = Omit<WorkspacePackage, 'scriptInfo'>

async function listPackages(root: string): Promise<Listed[]> {
  const directories = await packageDirectories(root)
  const manifests = directories.map((directory) => ({
    directory,
    manifest: readManifest(root, directory),
  }))
  const names = new Set(
    manifests.map(({ directory, manifest }) => packageName(directory, manifest)),
  )
  return manifests.map(({ directory, manifest }) => ({
    name: packageName(directory, manifest),
    dir: directory,
    path: path.join(root, directory),
    manifest,
    scripts: stringEntries(manifest.scripts),
    dependencies: localDependencies(manifest, names),
    framework: detectFramework(manifest),
  }))
}

/**
 * 填上脚本说明：scriptInfo.packages 里这个包的优先，其次 scriptInfo.common。包可以写包名、目录或 `.`。
 * 写了没有的包、包里没有的脚本时记进 problems，那条说明不生效。
 * 说明在列表里占一行：换行和连续的空白压成一个空格，压完是空的（包括写成 `''`）就当没写
 */
function withScriptInfo(packages: Listed[], settings: Settings): Described {
  const specific = new Map<Listed, Record<string, string>>()
  const problems: string[] = []
  const configured = Object.entries(settings.scriptInfo?.packages ?? {})
  for (const [key, descriptions] of configured) {
    const directory = path.posix.normalize(key.replaceAll('\\', '/')).replace(/(?<=.)\/$/u, '')
    const owner =
      packages.find((candidate) => candidate.name === key) ??
      packages.find((candidate) => candidate.dir === directory)
    if (owner === undefined) {
      problems.push(
        `把 ruleo.config.ts 的 scriptInfo.packages['${key}'] 改成仓库里的包名、相对根目录的目录或 .：没有这个包。`,
      )
      continue
    }
    const known = { ...specific.get(owner) }
    for (const [script, description] of Object.entries(descriptions)) {
      if (Object.hasOwn(owner.scripts, script)) {
        known[script] = description
        continue
      }
      problems.push(
        `去掉 ruleo.config.ts 的 scriptInfo.packages['${key}']['${script}']，或改成 ${owner.name} 里有的脚本：${owner.name} 的 package.json 里没有这个脚本。`,
      )
    }
    specific.set(owner, known)
  }
  const common = settings.scriptInfo?.common ?? {}
  const described = packages.map((item) => {
    const merged = { ...common, ...specific.get(item) }
    const scriptInfo = Object.fromEntries(
      Object.keys(item.scripts).flatMap((script) => {
        // 脚本可以叫 constructor：直接取会拿到对象自带的成员
        const written = Object.hasOwn(merged, script) ? merged[script] : undefined
        const description = written?.replaceAll(/\s+/gu, ' ').trim()
        return description === undefined || description === '' ? [] : [[script, description]]
      }),
    )
    return { ...item, scriptInfo }
  })
  return { packages: described, problems }
}

/** 包的目录（相对 root），根目录排第一个，其余按字母排序 */
async function packageDirectories(root: string): Promise<string[]> {
  const file = path.join(root, WORKSPACE_FILE)
  const patterns = existsSync(file) ? readPackagePatterns(readFileSync(file, 'utf8')) : []
  const found = patterns === undefined ? await listWithPnpm(root) : matchDirectories(root, patterns)
  const children = [...new Set(found)]
    .filter((directory) => directory !== '.')
    .toSorted((left, right) => compareStrings(left, right))
  return existsSync(path.join(root, MANIFEST)) ? ['.', ...children] : children
}

/** 和 pnpm 一样：模式匹配到的、里面有 package.json 的目录；`!` 开头的是排除，node_modules 里的不算 */
function matchDirectories(root: string, patterns: string[]): string[] {
  const normalize = (pattern: string): string => pattern.replace(/^\.\//u, '').replace(/\/+$/u, '')
  const include = patterns
    .filter((pattern) => !pattern.startsWith('!'))
    .map((pattern) => normalize(pattern))
  if (include.length === 0) return []
  const exclude = patterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => normalize(pattern.slice(1)))
  // pnpm 的排除项对着 package.json 匹配：`!packages/a` 只去掉 packages/a 这一个包，嵌套在里面的还在；
  // 写成 `!packages/a/**` 才是整个目录都不要。globSync 的 exclude 匹配到目录就不再往里找，所以只有后一种能交给它
  const isWholeTree = (pattern: string): boolean => pattern.endsWith('/**')
  const pruned = ['**/node_modules/**', ...exclude.filter((pattern) => isWholeTree(pattern))]
  const single = exclude.filter((pattern) => !isWholeTree(pattern))
  const excluded = new Set(
    single.length === 0 ? [] : globSync(single, { cwd: root, exclude: pruned }),
  )
  return globSync(include, { cwd: root, exclude: pruned })
    .filter((entry) => !excluded.has(entry))
    .map((entry) => toPosix(entry))
    .filter((directory) => existsSync(path.join(root, directory, MANIFEST)))
}

async function listWithPnpm(root: string): Promise<string[]> {
  try {
    const { stdout } = await promisify(execFile)('pnpm', ['ls', '-r', '--depth', '-1', '--json'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
    const entries = JSON.parse(stdout) as { path: string }[]
    return entries.map((entry) => toPosix(path.relative(root, entry.path)) || '.')
  } catch (error) {
    throw cliError(
      'WORKSPACE_INVALID',
      `把 ${path.join(root, WORKSPACE_FILE)} 的 packages 写成每行一个路径的列表（如 - 'packages/*'）：现在的写法认不出来，改用 pnpm ls 列出包也失败了。\n${errorMessage(error)}`,
      { cause: error },
    )
  }
}

/**
 * pnpm-workspace.yaml 里 packages 的值。没有这个字段时是空数组（不是 monorepo）；
 * 写法认不出来时返回 undefined，由调用方改用 pnpm。
 */
export function readPackagePatterns(source: string): string[] | undefined {
  // Windows 上有的编辑器会在开头加 BOM：不去掉的话认不出第一行的 packages，会当成不是 monorepo
  const lines = source.replace(/^\u{FEFF}/u, '').split(/\r?\n/u)
  const start = lines.findIndex((line) => /^(?<quote>["']?)packages\k<quote>\s*:/u.test(line))
  const first = lines[start]
  if (first === undefined) {
    // 整份写成 `{ packages: [...] }` 也是合法的 YAML，这里不认，交给 pnpm
    const content = lines.find((line) => !/^\s*(?:#.*|---\s*)?$/u.test(line))
    const isFlowMapping = content?.trimStart().startsWith('{') === true
    return isFlowMapping && /\bpackages\b/u.test(source) ? undefined : []
  }

  const inline = first.slice(first.indexOf(':') + 1).trim()
  if (inline !== '' && !inline.startsWith('#')) return readInlineList(inline)

  const patterns: string[] = []
  const following = lines.slice(start + 1)
  for (const line of following) {
    if (/^\s*(?:#.*)?$/u.test(line)) continue
    const item = /^\s*-\s+(?<value>.*)$/u.exec(line)?.groups?.value
    if (item === undefined) {
      // 顶格写的是下一个字段，列表到此为止；缩进的其他内容（多行字符串、嵌套）认不出
      if (/^\S/u.test(line)) break
      return undefined
    }
    const pattern = readScalar(item)
    if (pattern === undefined) return undefined
    patterns.push(pattern)
  }
  return patterns
}

/** `[a, 'b']`，只认写在一行里的；花括号里也有逗号，分不开，不认 */
function readInlineList(text: string): string[] | undefined {
  const body = /^\[(?<body>[^[\]{}]*)\]\s*(?:#.*)?$/u.exec(text)?.groups?.body
  if (body === undefined) return undefined
  if (body.trim() === '') return []
  const patterns = body.split(',').map((item) => readScalar(item))
  return patterns.includes(undefined) ? undefined : (patterns as string[])
}

/** 一个值：单引号、双引号（不认转义）或不带引号 */
function readScalar(text: string): string | undefined {
  const trimmed = text.trim()
  const single = /^'(?<value>(?:[^']|'')*)'\s*(?:#.*)?$/u.exec(trimmed)?.groups?.value
  if (single !== undefined) return single.replaceAll("''", "'")
  const double = /^"(?<value>[^"\\]*)"\s*(?:#.*)?$/u.exec(trimmed)?.groups?.value
  if (double !== undefined) return double
  const plain = trimmed.replace(/\s+#.*$/u, '')
  // 这些字符开头的不带引号的值在 YAML 里另有含义（别名、标签、流式写法等），冒号加空格是键值对
  const isAmbiguous = plain === '' || /^[!"#%&'*,\-:>?@[\]`{|}]/u.test(plain) || /:\s/u.test(plain)
  return isAmbiguous ? undefined : plain
}

function readManifest(root: string, directory: string): Record<string, unknown> {
  const file = path.join(root, directory, MANIFEST)
  try {
    const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest)) {
      return manifest as Record<string, unknown>
    }
    throw new TypeError('最外层不是对象')
  } catch (error) {
    throw cliError('WORKSPACE_INVALID', `修正 ${file} 里的错误后重试：${errorMessage(error)}`, {
      cause: error,
    })
  }
}

function packageName(directory: string, manifest: Record<string, unknown>): string {
  return typeof manifest.name === 'string' && manifest.name !== '' ? manifest.name : directory
}

/** 用 `workspace:` 依赖的本地包。写了别名的（`"别名": "workspace:包名@*"`）取真正的包名 */
function localDependencies(manifest: Record<string, unknown>, names: Set<string>): string[] {
  const found = new Set<string>()
  for (const field of DEPENDENCY_FIELDS) {
    const entries = Object.entries(stringEntries(manifest[field]))
    for (const [key, specifier] of entries) {
      if (!specifier.startsWith('workspace:')) continue
      const target = specifier.slice('workspace:'.length)
      const version = target.lastIndexOf('@')
      const name = version > 0 ? target.slice(0, version) : key
      if (names.has(name)) found.add(name)
    }
  }
  return [...found].toSorted((left, right) => compareStrings(left, right))
}

function detectFramework(manifest: Record<string, unknown>): Framework | undefined {
  const found = FRAMEWORKS.filter((framework) =>
    RUNTIME_FIELDS.some((field) => Object.hasOwn(stringEntries(manifest[field]), framework)),
  )
  return found.length === 1 ? found[0] : undefined
}

function stringEntries(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

/** 按码点比较：结果不随机器的语言环境变 */
function compareStrings(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

function toPosix(file: string): string {
  return file.split(path.sep).join('/')
}
