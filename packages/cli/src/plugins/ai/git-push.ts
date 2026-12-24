/**
 * 推回团队用到的 git 操作：找合并的基准、合并、在临时 worktree 里提交、推一个新分支。
 * 不碰团队仓库克隆的工作区：pull 会对它 reset --hard。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { rm, mkdtemp, writeFile } from 'node:fs/promises'

import type { Pin, GitContext } from './git.ts'

import { UsageError, unreachableHint } from '../../index.ts'
import {
  git,
  attempt,
  failure,
  commitOf,
  fetchAll,
  gitBytes,
  fetchFailed,
  referenceNotFound,
} from './git.ts'

export interface PushTarget {
  /** 合并到哪个分支 */
  branch: string
  /** 它现在最新的提交 */
  commit: string
}

/** 拉下最新的；固定在分支上时合并到那个分支，否则是默认分支（tag 和提交不能往上加东西） */
export async function fetchTarget(
  directory: string,
  pin: Pin | undefined,
  context: GitContext,
): Promise<PushTarget> {
  const problem = await fetchAll(directory, context)
  if (problem !== undefined) throw fetchFailed(problem)
  const branch =
    pin?.kind === 'branch'
      ? pin.ref.replace(/^refs\/heads\//u, '')
      : await defaultBranch(directory, context)
  const commit = await commitOf(directory, `refs/remotes/origin/${branch}`, context)
  if (commit === undefined) throw referenceNotFound(branch)
  return { branch, commit }
}

async function defaultBranch(directory: string, context: GitContext): Promise<string> {
  let output: string
  try {
    output = await git(directory, ['ls-remote', '--symref', 'origin', 'HEAD'], context)
  } catch (error) {
    throw fetchFailed(failure(error))
  }
  return /^ref: refs\/heads\/(\S+)\s+HEAD$/mu.exec(output)?.[1] ?? 'HEAD'
}

/** 某个提交里的一个文件；没有时 undefined */
export function fileAt(
  directory: string,
  { commit, file }: { commit: string; file: string },
  context: GitContext,
): Promise<Buffer | undefined> {
  const parameters = ['cat-file', 'blob', `${commit}:${file}`]
  return attempt(gitBytes(directory, parameters, context), context)
}

/** 在团队仓库的历史里从新到旧找一个文件的某一版；都不是时 undefined */
export async function findVersion(
  directory: string,
  file: string,
  isWanted: (content: Buffer) => boolean,
  context: GitContext,
): Promise<Buffer | undefined> {
  const parameters = ['log', '--all', '--full-history', '--format=%H', '--', file]
  const output = await git(directory, parameters, context)
  const commits = output.split('\n').filter((line) => line !== '')
  for (const commit of commits) {
    const content = await fileAt(directory, { commit, file }, context)
    if (content !== undefined && isWanted(content)) return content
  }
  return undefined
}

/** 三方合并；两边改了同一处、或者是二进制文件时 undefined */
export async function merge(
  { mine, base, theirs }: { mine: Buffer; base: Buffer; theirs: Buffer },
  context: GitContext,
): Promise<Buffer | undefined> {
  if (theirs.equals(base) || theirs.equals(mine)) return mine
  if (mine.equals(base)) return theirs
  const directory = await mkdtemp(path.join(tmpdir(), 'ruleo-merge-'))
  try {
    /* eslint-disable cli/ai-no-write-file -- 刚建的临时目录，合并完就删：没有要保住的旧内容 */
    await writeFile(path.join(directory, 'mine'), mine)
    await writeFile(path.join(directory, 'base'), base)
    await writeFile(path.join(directory, 'theirs'), theirs)
    /* eslint-enable cli/ai-no-write-file -- 只放开上面三行 */
    const parameters = ['merge-file', '-p', 'mine', 'base', 'theirs']
    return await attempt(gitBytes(directory, parameters, context), context)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** 检出 `commit` 到一个临时 worktree 里执行，完了删掉 */
export async function inWorktree<Value>(
  directory: string,
  commit: string,
  context: GitContext,
  execute: (worktree: string) => Promise<Value>,
): Promise<Value> {
  const worktree = `${directory}-push`
  const clean = async () => {
    await rm(worktree, { recursive: true, force: true })
    await git(directory, ['worktree', 'prune'], context)
  }
  // 上次中途被杀掉留下的
  await clean()
  await git(directory, ['worktree', 'add', '--quiet', '--detach', worktree, commit], context)
  try {
    return await execute(worktree)
  } finally {
    await clean()
  }
}

/** 暂存这些文件，返回和目标分支的差别；没有差别时是空的 */
export async function stage(
  worktree: string,
  files: string[],
  context: GitContext,
): Promise<string> {
  // 团队仓库的 .gitignore 忽略的也要加：是使用者写明了要推的
  await git(worktree, ['add', '--force', '--', ...files], context)
  const parameters = ['diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv']
  return git(worktree, parameters, context)
}

const DENIED =
  /denied|permission|not allowed|unauthori[sz]ed|authentication failed|forbidden|\b40[13]\b|could not read username|protected branch|unable to create temporary/iu

/** 提交暂存的内容，推成远端的一个新分支；返回提交号 */
export async function commitAndPush(
  worktree: string,
  { branch, message }: { branch: string; message: string },
  context: GitContext,
): Promise<string> {
  try {
    await git(worktree, ['commit', '--quiet', '--message', message], context)
  } catch (error) {
    throw new UsageError(
      `按 git 的提示改好后重试：提交失败了，什么都没有推（${failure(error)}）。`,
      { code: 'AI_PUSH_FAILED', cause: error },
    )
  }
  try {
    // 用英文输出：下面要从里面认出是不是没有权限
    const inEnglish = { ...context, env: { ...context.env, LC_ALL: 'C' } }
    await git(worktree, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`], inEnglish)
  } catch (error) {
    const detail = failure(error)
    // 连不上时 ssh 也会说「检查访问权限」：先认连不上
    const hint = unreachableHint(detail, { target: '团队仓库' })
    throw hint === undefined && DENIED.test(detail)
      ? new UsageError(
          `让管理员给你团队仓库的写权限，或者把改动发给有权限的人：没有权限推分支，你本地的内容没有动（${detail}）。`,
          { code: 'AI_PUSH_DENIED', cause: error },
        )
      : new UsageError(pushFailed(detail, hint), { code: 'AI_PUSH_FAILED', cause: error })
  }
  return git(worktree, ['rev-parse', 'HEAD'], context)
}

function pushFailed(detail: string, hint: string | undefined): string {
  const failed = `推送失败了，你本地的内容没有动（${detail}）。`
  return hint === undefined ? `检查网络后重试：${failed}` : `${hint}\n${failed}`
}

/** 新建合并请求的网页；认不出是哪个平台时 undefined（不猜，免得给一个打不开的链接） */
export function requestUrl(
  repository: string,
  { base, branch }: { base: string; branch: string },
): string | undefined {
  // git@host:组/仓库.git、ssh://git@host:22/组/仓库.git、https://用户:token@host/组/仓库.git
  const match =
    /^(?:[a-z+]+:\/\/)(?:[^@/]+@)?(?<host>[^:/]+)(?::\d+)?\/(?<path>.+)$/iu.exec(repository) ??
    /^(?:[^@/]+@)(?<host>[^:/]+):(?<path>[^/].*)$/u.exec(repository)
  const { host, path: location } = match?.groups ?? {}
  if (host === undefined || location === undefined) return undefined
  const project = `https://${host}/${location.replace(/\/$/u, '').replace(/\.git$/u, '')}`
  const [source, target] = [encodeURIComponent(branch), encodeURIComponent(base)]
  if (host === 'github.com') return `${project}/compare/${target}...${source}?expand=1`
  if (host === 'gitlab.com' || host.startsWith('gitlab.')) {
    return `${project}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${source}&merge_request%5Btarget_branch%5D=${target}`
  }
  if (host === 'bitbucket.org') {
    return `${project}/pull-requests/new?source=${source}&dest=${target}`
  }
  return undefined
}
