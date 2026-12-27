/**
 * 运行 git 子进程。去掉指向某个仓库的 GIT_* 环境变量：在 git hook 等环境里运行时，
 * 继承下来的 GIT_DIR / GIT_WORK_TREE 会让 git 操作外层仓库，而不是 cwd 指定的目录。
 *
 * 不用同步的 spawnSync：拉取要等网络，这段时间里调用方（ruleo）还要刷新加载状态、响应中断。
 */

import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

import { TemplateError } from './errors.ts'

const execute = promisify(execFile)

export interface GitOptions {
  cwd: string
  /** 中断时让 git 一起停 */
  signal?: AbortSignal | undefined
  /** 写进 stdin 的内容 */
  input?: Buffer | string
  /** 另外要设的环境变量 */
  env?: Record<string, string>
}

export interface GitRun {
  isOk: boolean
  /** git 的退出码；被信号结束时没有 */
  exitCode?: number
  stdout: string
  stderr: string
}

/** 会改变 git 操作哪个仓库的环境变量 */
const REPOSITORY_VARIABLES = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
]

function gitEnvironment(): NodeJS.ProcessEnv {
  const environment = { ...process.env }
  for (const name of REPOSITORY_VARIABLES) delete environment[name]
  return environment
}

/** 没装 git 时报错。在改动文件系统之前调用：生成到一半才发现没有 git，留下的目录要使用者自己清理 */
export async function assertGitAvailable(): Promise<void> {
  await runGit(['--version'], { cwd: process.cwd() })
}

/** 在 cwd 里运行 git；没装 git、被中断时报错，git 自己失败了由调用方判断 */
export async function runGit(
  gitArguments: string[],
  { cwd, signal, env, input }: GitOptions,
): Promise<GitRun> {
  try {
    const running = execute('git', gitArguments, {
      cwd,
      signal,
      encoding: 'utf8',
      env: { ...gitEnvironment(), ...env },
      // ls-files 列出整个工作区，默认的 1 MB 不够大时会被当成出错
      maxBuffer: 64 * 1024 * 1024,
    })
    if (input !== undefined) {
      // git 没起来、提前退出时写不进去：结果由下面等到的报错给
      running.child.stdin?.on('error', () => {})
      running.child.stdin?.end(input)
    }
    const { stdout, stderr } = await running
    return { isOk: true, exitCode: 0, stdout, stderr }
  } catch (error) {
    signal?.throwIfAborted()
    const failed = error as Error & { code?: unknown; stdout: string; stderr: string }
    // git 跑起来又失败了时 code 是退出码，被信号结束时是 null；是字符串说明没跑起来
    if (typeof failed.code === 'string') {
      throw new TemplateError(`没有找到 git，先安装 git 再运行。\n${failed.message}`)
    }
    return {
      isOk: false,
      ...(typeof failed.code === 'number' && { exitCode: failed.code }),
      stdout: failed.stdout,
      stderr: failed.stderr,
    }
  }
}

/** 在 cwd 里运行 git，失败时报错：第一行是 `message`（一句完整的修改方法），后面附上 git 的原始报错 */
export async function runGitOrThrow(
  gitArguments: string[],
  options: GitOptions,
  message: string,
): Promise<string> {
  const { isOk, stdout, stderr } = await runGit(gitArguments, options)
  if (!isOk) throw new TemplateError(`${message}\n${stderr.trim()}`)
  return stdout
}

/** 目录是否在某个 git 仓库的工作区里（在 .git 目录里面不算） */
export async function isInsideWorkTree(directory: string, signal?: AbortSignal): Promise<boolean> {
  const { isOk, stdout } = await runGit(['rev-parse', '--is-inside-work-tree'], {
    cwd: directory,
    signal,
  })
  return isOk && stdout.trim() === 'true'
}
