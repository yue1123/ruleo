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
  scripts: Record<string, string>
}

/**
 * 仓库根目录：从 cwd 往上最近的、没有 `extends` 的 turbo.json 所在目录。
 * 包级 turbo.json 必须写 `extends: ["//"]`，根目录的不能写；不取最外层的，仓库可能嵌在另一个仓库里（如 git worktree）。
 */
export function findRoot(cwd: string): string {
  for (let directory = realpathSync(cwd); ; directory = path.dirname(directory)) {
    const file = path.join(directory, 'turbo.json')
    if (existsSync(file) && !/"extends"\s*:/.test(readFileSync(file, 'utf8'))) return directory
    if (path.dirname(directory) === directory) break
  }
  throw new DiscoverError('没找到 turbo.json：在 Turborepo 仓库里运行 turbo-discover。')
}

/** 优先用仓库自己安装的 turbo，没有时用 PATH 里的 */
function turboBinary(root: string): string {
  const local = path.join(root, 'node_modules/.bin/turbo')
  return existsSync(local) ? local : 'turbo'
}

async function turbo(
  root: string,
  parameters: string[],
): Promise<{ stderr: string; stdout: string }> {
  try {
    return await run(turboBinary(root), parameters, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string; stdout?: string }
    if (failure.code === 'ENOENT') {
      throw new DiscoverError(
        '没找到 turbo：在仓库根目录安装 turbo（pnpm add -Dw turbo）后再运行。',
        {
          cause: error,
        },
      )
    }
    throw new TurboFailure(failure.stderr ?? '', failure.stdout ?? '')
  }
}

class TurboFailure extends Error {
  override name = 'TurboFailure'

  readonly stderr: string

  constructor(stderr: string, stdout: string) {
    super(`turbo 运行失败：\n${stderr}${stdout}`)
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

export async function listPackages(root: string): Promise<WorkspacePackage[]> {
  const { stdout } = await turbo(root, ['query', PACKAGES_QUERY])
  const { data } = JSON.parse(stdout) as QueryResult
  return data.packages.items.map((item) => ({
    directory: item.path,
    name: item.name,
    scripts: readScripts(path.join(root, item.path, 'package.json')),
  }))
}

/** 脚本以 package.json 为准（turbo query 的 tasks 还会列出只在 turbo.json 里声明、包里没有脚本的任务） */
function readScripts(file: string): Record<string, string> {
  const { scripts = {} } = JSON.parse(readFileSync(file, 'utf8')) as {
    scripts?: Record<string, string>
  }
  return Object.fromEntries(
    Object.entries(scripts).filter(([, script]) => typeof script === 'string'),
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
  root: string,
  names: string[],
): Promise<Map<string, DeclaredTask>> {
  let remaining = [...new Set(names)]
  for (let attempt = 0; attempt < 2 && remaining.length > 0; attempt += 1) {
    try {
      const { stdout } = await turbo(root, ['run', ...remaining, '--dry=json'])
      const dryRun = JSON.parse(stdout) as DryRun
      const tasks = new Map<string, DeclaredTask>()
      for (const task of dryRun.tasks) {
        if (task.command === '<NONEXISTENT>') continue
        const { cache, outputs, persistent } = task.resolvedTaskDefinition
        tasks.set(task.taskId, { cache, outputs, persistent })
      }
      return tasks
    } catch (error) {
      if (!(error instanceof TurboFailure)) throw error
      const missing = new Set(
        Array.from(error.stderr.matchAll(/Could not find task `([^`]+)`/g), (match) => match[1]),
      )
      if (missing.size === 0) throw error
      remaining = remaining.filter((name) => !missing.has(name))
    }
  }
  return new Map()
}
