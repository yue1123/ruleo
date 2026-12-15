/**
 * 用到的 git 操作：克隆、刷新团队仓库，以及项目的 `.git/info/exclude` 里 ruleo 的那一段
 * （workspace 范围下 ruleo 写进项目的文件不该出现在 git status 里，照 teamai 的 git-exclude.ts）。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import type { Context } from '../../index.ts'

import { editBlock } from './blocks.ts'
import { UsageError } from '../../index.ts'

const execute = promisify(execFile)

/** 运行 git 要用到上下文里的哪些 */
export type GitContext = Pick<Context, 'env' | 'signal'>

async function git(cwd: string, parameters: string[], context: GitContext): Promise<string> {
  const { stdout } = await execute('git', parameters, {
    cwd,
    signal: context.signal,
    // 拉不下来就报错，不在 agent 和 CI 里停下来等人输密码
    env: { ...context.env, GIT_TERMINAL_PROMPT: '0' },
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
  context: GitContext,
): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true })
  try {
    await git(path.dirname(target), ['clone', '--quiet', '--', repository, target], context)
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
  context: GitContext,
): Promise<string | undefined> {
  try {
    await git(directory, ['fetch', '--quiet', 'origin', 'HEAD'], context)
    await git(directory, ['reset', '--hard', '--quiet', 'FETCH_HEAD'], context)
    return undefined
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw gitMissing(error)
    return failure(error)
  }
}

export async function revisionOf(
  directory: string,
  context: GitContext,
): Promise<string | undefined> {
  try {
    return await git(directory, ['rev-parse', '--short', 'HEAD'], context)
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

/** 项目的 `.git/info/exclude` */
export interface ExcludeFile {
  file: string
  /** 项目在仓库的哪个子目录里（`web/`），就在根目录时是空的：exclude 里的路径从仓库根目录算 */
  prefix: string
}

/** 不是 git 仓库时 undefined。worktree 里是主仓库的那一份：几个 worktree 共用一个文件 */
export async function excludeFileOf(
  root: string,
  context: GitContext,
): Promise<ExcludeFile | undefined> {
  try {
    const output = await git(
      root,
      ['rev-parse', '--git-path', 'info/exclude', '--show-prefix'],
      context,
    )
    const [file = '', prefix = ''] = output.split('\n', 2)
    return { file: path.resolve(root, file), prefix }
  } catch {
    return undefined
  }
}

/** 路径写成 gitignore 的一行：从仓库根目录算，特殊字符前面加反斜杠，只匹配这一个文件 */
function excludePattern(file: string): string {
  const escaped = file.replaceAll(/[*?[\\]/gu, String.raw`\$&`)
  // 行尾的空格不加反斜杠会被 git 忽略
  return `/${escaped.replace(/ +$/u, (spaces) => String.raw`\ `.repeat(spaces.length))}`
}

export function excludeMarkers(id: string): { start: string; end: string } {
  return { start: `# [ruleo:ai:start ${id}]`, end: `# [ruleo:ai:end ${id}]` }
}

/**
 * 把 ruleo 写进项目的文件（相对项目根目录，`/` 分隔）写成 exclude 里的一段，段外的内容不动；没有文件时删掉这一段。
 * 几个 worktree、一个仓库里的几个项目共用这个文件，所以每个项目一段，按 `id` 区分，只动自己的。
 * 这一段的标记被改坏了时不动文件，返回 malformed。
 */
export async function writeExclude(
  { file, prefix }: ExcludeFile,
  id: string,
  paths: string[],
): Promise<'malformed' | 'ok'> {
  let text: string | undefined
  try {
    text = await readFile(file, 'utf8')
  } catch {
    text = undefined
  }
  const markers = excludeMarkers(id)
  const patterns = paths.map((item) => excludePattern(`${prefix}${item}`))
  const block =
    paths.length === 0 ? undefined : [markers.start, ...patterns, markers.end].join('\n')
  const edit = editBlock(text, block, markers)
  if (edit.kind === 'malformed') return 'malformed'
  if (edit.text === (text ?? '')) return 'ok'
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, edit.text)
  return 'ok'
}
