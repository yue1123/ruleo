/**
 * 用到的 git 操作：克隆、刷新团队仓库，以及项目的 `.git/info/exclude` 里 ruleo 的那一段
 * （workspace 范围下 ruleo 写进项目的文件不该出现在 git status 里，照 teamai 的 git-exclude.ts）。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import { editBlock } from './blocks.ts'
import { UsageError } from '../../index.ts'

const execute = promisify(execFile)

async function git(cwd: string, parameters: string[], signal: AbortSignal): Promise<string> {
  const { stdout } = await execute('git', parameters, {
    cwd,
    signal,
    // 拉不下来就报错，不在 agent 和 CI 里停下来等人输密码
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    maxBuffer: 16 * 1024 * 1024,
  })
  return stdout.trim()
}

function failure(error: unknown): string {
  const { stderr, message } = error as { stderr?: string; message: string }
  const detail = stderr?.trim() ?? ''
  return detail === '' ? message : detail
}

export async function cloneTeamRepository(
  repository: string,
  target: string,
  signal: AbortSignal,
): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true })
  try {
    await git(path.dirname(target), ['clone', '--quiet', '--', repository, target], signal)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw gitMissing(error)
    throw new UsageError(
      `检查团队仓库的地址和访问权限后重试：git clone ${repository} 失败了（${failure(error)}）。`,
      {
        code: 'AI_CLONE_FAILED',
        cause: error,
      },
    )
  }
}

/** 拉到团队仓库的最新提交；失败时返回原因，调用方警告后用上次拉下来的版本 */
export async function refreshTeamRepository(
  directory: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    await git(directory, ['fetch', '--quiet', 'origin', 'HEAD'], signal)
    await git(directory, ['reset', '--hard', '--quiet', 'FETCH_HEAD'], signal)
    return undefined
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw gitMissing(error)
    return failure(error)
  }
}

export async function revisionOf(
  directory: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    return await git(directory, ['rev-parse', '--short', 'HEAD'], signal)
  } catch {
    // 空仓库还没有提交
    return undefined
  }
}

function gitMissing(error: unknown): UsageError {
  return new UsageError('先安装 git：团队仓库用 git 拉取。', {
    code: 'AI_GIT_NOT_FOUND',
    cause: error,
  })
}

const EXCLUDE_MARKERS = { start: '# [ruleo:ai:start]', end: '# [ruleo:ai:end]' }

/** 项目的 .git/info/exclude（worktree 里是主仓库的那一份）；不是 git 仓库时 undefined */
export async function excludeFileOf(
  root: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    const file = await git(root, ['rev-parse', '--git-path', 'info/exclude'], signal)
    return path.resolve(root, file)
  } catch {
    return undefined
  }
}

/**
 * 把 ruleo 写进项目的文件（相对根目录，`/` 分隔）写成 exclude 里的一段，段外的内容不动；没有文件时删掉这一段。
 * 这一段的标记被改坏了时不动文件，返回 malformed。
 */
export async function writeExclude(file: string, paths: string[]): Promise<'malformed' | 'ok'> {
  let text: string | undefined
  try {
    text = await readFile(file, 'utf8')
  } catch {
    text = undefined
  }
  const block =
    paths.length === 0
      ? undefined
      : [EXCLUDE_MARKERS.start, ...paths.map((item) => `/${item}`), EXCLUDE_MARKERS.end].join('\n')
  const edit = editBlock(text, block, EXCLUDE_MARKERS)
  if (edit.kind === 'malformed') return 'malformed'
  if (edit.text === (text ?? '')) return 'ok'
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, edit.text)
  return 'ok'
}
