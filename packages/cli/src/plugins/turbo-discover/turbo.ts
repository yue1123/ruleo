/**
 * 向 turbo 要数据：有哪些包和脚本（`turbo query`），每个任务最终生效的配置（`turbo run --dry=json`）。
 * 生效的配置不自己算，`extends`、包级 turbo.json 的合并都由 turbo 完成；自己读 turbo.json 只为两件事：
 * 哪个文件是根目录的（有没有顶层的 `extends`），某个任务写在哪个文件里（改法要写到那里才管用）。
 */

import path from 'node:path'
import { parse } from 'jsonc-parser'
import { execFile } from 'node:child_process'
import { promisify, stripVTControlCharacters } from 'node:util'
import { existsSync, readFileSync, realpathSync } from 'node:fs'

import type { DeclaredTask } from './types.ts'

import { DiscoverError } from './settings.ts'

const run = promisify(execFile)

export interface WorkspacePackage {
  /** 包目录，相对仓库根目录（根目录是空字符串） */
  directory: string
  /** 包名，根目录是 `//` */
  name: string
  /** 解析后的 package.json */
  packageJson: Record<string, unknown>
  scripts: Record<string, string>
}

/** turbo 认的配置文件名（同一个目录只能有其中一个） */
const TURBO_CONFIG_FILES = ['turbo.json', 'turbo.jsonc'] as const

/** 目录里 turbo 的配置文件名；都没有时返回 undefined */
function turboConfigName(directory: string): string | undefined {
  return TURBO_CONFIG_FILES.find((name) => existsSync(path.join(directory, name)))
}

/**
 * 仓库根目录：从 cwd 往上最近的、没有 `extends` 的 turbo.json / turbo.jsonc 所在目录；不在 Turborepo 仓库里时是 undefined。
 * 包级 turbo.json 必须写 `extends: ["//"]`，根目录的不能写；不取最外层的，仓库可能嵌在另一个仓库里（如 git worktree）。
 */
function findTurboRoot(cwd: string): string | undefined {
  for (let directory = realpathSync(cwd); ; directory = path.dirname(directory)) {
    const config = readTurboConfig(directory)
    if (config !== undefined && config.extends === undefined) return directory
    if (path.dirname(directory) === directory) return undefined
  }
}

/** 这个目录本身就是 Turborepo 仓库的根目录 */
export function isTurboRoot(directory: string): boolean {
  return findTurboRoot(directory) === realpathSync(directory)
}

/** 目录里 turbo 的配置，原样读出来；没有时是 undefined。写坏了的读到哪算哪：turbo 自己会报错 */
function readTurboConfig(directory: string): { extends?: unknown; tasks?: unknown } | undefined {
  const name = turboConfigName(directory)
  if (name === undefined) return undefined
  const config: unknown = parse(readFileSync(path.join(directory, name), 'utf8'), [], {
    allowTrailingComma: true,
  })
  return typeof config === 'object' && config !== null ? config : {}
}

export function findRoot(cwd: string): string {
  const root = findTurboRoot(cwd)
  if (root !== undefined) return root
  throw new DiscoverError(
    '没找到 turbo.json（或 turbo.jsonc）：在 Turborepo 仓库里运行 pnpm ruleo turbo-discover。',
    { code: 'TURBO_CONFIG_NOT_FOUND' },
  )
}

/** 某个目录里 turbo 的配置文件，以及里面写了哪些任务 */
export interface TurboConfig {
  /** 相对仓库根目录；还不存在时是要新建的 turbo.json */
  file: string
  exists: boolean
  /** `tasks` 下的键，原样：`build`、`包名#build`、`//#build` */
  tasks: ReadonlySet<string>
  /** `extends` 里除了根目录（`//`）还有别的包：没写在这个文件里的任务可能来自那些包 */
  extendsOthers: boolean
}

/** 包目录（相对 root）里 turbo 的配置文件 */
export function turboConfigFile(root: string, directory: string): TurboConfig {
  const name = turboConfigName(path.join(root, directory))
  const config = readTurboConfig(path.join(root, directory)) ?? {}
  const { tasks } = config
  return {
    exists: name !== undefined,
    file: path.posix.join(directory, name ?? 'turbo.json'),
    tasks: new Set(typeof tasks === 'object' && tasks !== null ? Object.keys(tasks) : []),
    extendsOthers: Array.isArray(config.extends) && config.extends.some((item) => item !== '//'),
  }
}

/** 优先用仓库自己安装的 turbo，没有时用 PATH 里的 */
function turboBinary(root: string): string {
  const local = path.join(root, 'node_modules/.bin/turbo')
  return existsSync(local) ? local : 'turbo'
}

/** 一次发现过程里调用 turbo 的地方共用：仓库根目录，以及中断信号（Ctrl+C 时让 turbo 一起停） */
export interface TurboTarget {
  root: string
  signal?: AbortSignal | undefined
}

async function turbo(
  { root, signal }: TurboTarget,
  parameters: string[],
): Promise<{ stderr: string; stdout: string }> {
  try {
    // 设了 FORCE_COLOR 时 turbo 的报错里夹着颜色码，认不出任务名
    return await run(turboBinary(root), ['--no-color', ...parameters], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      signal,
    })
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string; stdout?: string }
    if (failure.code === 'ENOENT') {
      throw new DiscoverError(
        '没找到 turbo：在仓库根目录安装 turbo（pnpm add -Dw turbo）后再运行。',
        { cause: error, code: 'TURBO_NOT_FOUND' },
      )
    }
    throw new TurboFailure(failure.stderr ?? '', failure.stdout ?? '')
  }
}

/** turbo 本身报错：第一行说明怎么排查，后面附上 turbo 的原始输出 */
class TurboFailure extends DiscoverError {
  override name = 'TurboFailure'

  readonly stderr: string

  constructor(stderr: string, stdout: string) {
    super(
      `turbo 运行失败：先在仓库根目录直接运行 turbo（如 turbo run build --dry），按它的报错修好配置后再运行 pnpm ruleo turbo-discover。\n${stderr}${stdout}`,
      { code: 'TURBO_FAILED' },
    )
    this.stderr = stderr
  }
}

const PACKAGES_QUERY = '{ packages { items { name path } } }'

interface QueryResult {
  data: {
    packages: {
      items: { name: string; path: string }[]
    }
  }
}

export async function listPackages(target: TurboTarget): Promise<WorkspacePackage[]> {
  const { stdout } = await turbo(target, ['query', PACKAGES_QUERY])
  const { data } = JSON.parse(stdout) as QueryResult
  return data.packages.items.map((item) => {
    const packageJson = JSON.parse(
      readFileSync(path.join(target.root, item.path, 'package.json'), 'utf8'),
    ) as Record<string, unknown>
    return { directory: item.path, name: item.name, packageJson, scripts: readScripts(packageJson) }
  })
}

/** 脚本以 package.json 为准（turbo query 的 tasks 还会列出只在 turbo.json 里声明、包里没有脚本的任务） */
function readScripts({ scripts }: Record<string, unknown>): Record<string, string> {
  if (typeof scripts !== 'object' || scripts === null) return {}
  return Object.fromEntries(
    Object.entries(scripts).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

interface DryRun {
  /** 单包仓库（没有 workspace）时是 false */
  monorepo: boolean
  tasks: {
    command: string
    resolvedTaskDefinition: { cache: boolean; outputs: string[]; persistent: boolean }
    taskId: string
  }[]
}

export interface ResolvedTasks {
  /** 每个已声明任务最终生效的配置，键是 `包名#脚本名`（根目录是 `//#脚本名`，单包仓库也是） */
  declared: Map<string, DeclaredTask>
  /** 单包仓库：turbo.json 里只能写脚本名，写成 `//#脚本名` turbo 会报错 */
  isSinglePackage: boolean
}

/**
 * 每个已声明任务最终生效的配置。
 * turbo 遇到没声明的任务名会整体报错，所以先去掉报错里列出的任务名再试一次。
 */
export async function resolveTasks(target: TurboTarget, names: string[]): Promise<ResolvedTasks> {
  let remaining = [...new Set(names)]
  // 一次就能认出全部没声明的任务名，留一次余量；还失败说明不是任务名的问题
  for (let attempt = 0; remaining.length > 0; attempt += 1) {
    try {
      const { stdout } = await turbo(target, ['run', ...remaining, '--dry=json'])
      const dryRun = JSON.parse(stdout) as DryRun
      const isSinglePackage = !dryRun.monorepo
      // 单包仓库里，turbo 给没写进 turbo.json 的脚本也补上一份不缓存的配置，看起来像声明过：以文件里写的为准
      const written = isSinglePackage ? turboConfigFile(target.root, '').tasks : undefined
      const declared = new Map<string, DeclaredTask>()
      for (const { command, taskId, resolvedTaskDefinition } of dryRun.tasks) {
        if (command === '<NONEXISTENT>' || written?.has(taskId) === false) continue
        const { cache, outputs, persistent } = resolvedTaskDefinition
        declared.set(isSinglePackage ? `//#${taskId}` : taskId, { cache, outputs, persistent })
      }
      return { declared, isSinglePackage }
    } catch (error) {
      if (!(error instanceof TurboFailure) || attempt >= 2) throw error
      const missing = missingTasks(error.stderr, remaining)
      if (missing.size === 0) throw error
      remaining = remaining.filter((name) => !missing.has(name))
    }
  }
  return { declared: new Map(), isSinglePackage: false }
}

/**
 * 报错里列出的没声明的任务名。turbo 在非终端里按 80 列折行，长任务名会被切成两行，
 * 续行前面还有 `|` 和缩进，所以不从报错里截取，而是去掉空白和 `|` 后逐个比对已知的任务名。
 */
function missingTasks(stderr: string, names: string[]): Set<string> {
  const compact = (text: string) => text.replaceAll(/[\s|]/g, '')
  const message = compact(stripVTControlCharacters(stderr))
  return new Set(names.filter((name) => message.includes(`Couldnotfindtask\`${compact(name)}\``)))
}
