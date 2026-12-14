/**
 * 向 turbo 要数据：有哪些包和脚本（`turbo query`），每个任务最终生效的配置（`turbo run --dry=json`）。
 * 不自己解析 turbo.json，`extends`、包级 turbo.json 的合并都由 turbo 完成。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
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
export function findTurboRoot(cwd: string): string | undefined {
  for (let directory = realpathSync(cwd); ; directory = path.dirname(directory)) {
    const name = turboConfigName(directory)
    if (name && !/"extends"\s*:/.test(readFileSync(path.join(directory, name), 'utf8')))
      return directory
    if (path.dirname(directory) === directory) return undefined
  }
}

export function findRoot(cwd: string): string {
  const root = findTurboRoot(cwd)
  if (root !== undefined) return root
  throw new DiscoverError(
    '没找到 turbo.json（或 turbo.jsonc）：在 Turborepo 仓库里运行 pnpm ruleo turbo-discover。',
    { code: 'TURBO_CONFIG_NOT_FOUND' },
  )
}

/** 包目录（相对 root）里 turbo 的配置文件：已有的那个，没有时是要新建的 turbo.json */
export function turboConfigFile(
  root: string,
  directory: string,
): { exists: boolean; file: string } {
  const name = turboConfigName(path.join(root, directory))
  return { exists: name !== undefined, file: path.posix.join(directory, name ?? 'turbo.json') }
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
    return await run(turboBinary(root), parameters, {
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
  tasks: {
    command: string
    resolvedTaskDefinition: { cache: boolean; outputs: string[]; persistent: boolean }
    taskId: string
  }[]
}

/**
 * 每个已声明任务最终生效的配置，键是 `包名#脚本名`。
 * turbo 遇到没声明的任务名会整体报错，所以先去掉报错里列出的任务名再试一次。
 */
export async function resolveTasks(
  target: TurboTarget,
  names: string[],
): Promise<Map<string, DeclaredTask>> {
  let remaining = [...new Set(names)]
  // 一次就能认出全部没声明的任务名，留一次余量；还失败说明不是任务名的问题
  for (let attempt = 0; remaining.length > 0; attempt += 1) {
    try {
      const { stdout } = await turbo(target, ['run', ...remaining, '--dry=json'])
      const dryRun = JSON.parse(stdout) as DryRun
      const tasks = new Map<string, DeclaredTask>()
      for (const task of dryRun.tasks) {
        if (task.command === '<NONEXISTENT>') continue
        const { cache, outputs, persistent } = task.resolvedTaskDefinition
        tasks.set(task.taskId, { cache, outputs, persistent })
      }
      return tasks
    } catch (error) {
      if (!(error instanceof TurboFailure) || attempt >= 2) throw error
      const missing = missingTasks(error.stderr, remaining)
      if (missing.size === 0) throw error
      remaining = remaining.filter((name) => !missing.has(name))
    }
  }
  return new Map()
}

/**
 * 报错里列出的没声明的任务名。turbo 在非终端里按 80 列折行，长任务名会被切成两行，
 * 续行前面还有 `|` 和缩进，所以不从报错里截取，而是去掉空白和 `|` 后逐个比对已知的任务名。
 */
function missingTasks(stderr: string, names: string[]): Set<string> {
  const compact = (text: string) => text.replaceAll(/[\s|]/g, '')
  const message = compact(stderr)
  return new Set(names.filter((name) => message.includes(`Couldnotfindtask\`${compact(name)}\``)))
}
