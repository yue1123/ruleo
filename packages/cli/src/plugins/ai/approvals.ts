/**
 * 同意过的 hook，记在 `~/.ruleo/ai/approvals.json`：团队仓库 → hook 名 → 同意过的版本。
 *
 * 团队仓库里的 hook 会在每个成员的机器上执行命令，所以每个版本都要成员自己看过、同意过才写进工具；
 * 内容（命令、事件、matcher、脚本的任何一个字节）变了就是新版本，要重新同意。
 * 按团队仓库记而不是按项目：同一份内容在一个 worktree 里同意过，别的 worktree 不用再问。
 */

import path from 'node:path'
import { rm, mkdir, readFile } from 'node:fs/promises'

import type { TeamHook } from './hooks.ts'

import { aiHome } from './state.ts'
import { UsageError } from '../../index.ts'
import { writeFileSafely } from './files.ts'

type Approvals = Record<string, Record<string, string[]>>

function approvalsFile(): string {
  return path.join(aiHome(), 'approvals.json')
}

async function readApprovals(): Promise<Approvals> {
  let text: string
  try {
    text = await readFile(approvalsFile(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
  try {
    return JSON.parse(text) as Approvals
  } catch (error) {
    throw new UsageError(
      `删掉 ${approvalsFile()} 后重新运行 pnpm ruleo ai approve：这个文件读不出来（${(error as Error).message}）。`,
      { code: 'AI_STATE_BROKEN', cause: error },
    )
  }
}

/** 返回判断一个 hook 同意过没有的函数 */
export async function approvalsOf(repository: string): Promise<(hook: TeamHook) => boolean> {
  const approvals = await readApprovals()
  return ({ name, version }) => approvals[repository]?.[name]?.includes(version) === true
}

/** 忘掉这个团队仓库的：没有哪个范围再接入它时，以后重新接入要重新同意 */
export async function forgetApprovals(repository: string): Promise<void> {
  const approvals = await readApprovals()
  if (approvals[repository] === undefined) return
  const { [repository]: _removed, ...rest } = approvals
  await (Object.keys(rest).length === 0
    ? rm(approvalsFile(), { force: true })
    : writeFileSafely(approvalsFile(), `${JSON.stringify(rest, undefined, 2)}\n`))
}

export async function recordApprovals(repository: string, hooks: TeamHook[]): Promise<void> {
  const approvals = await readApprovals()
  const names = { ...approvals[repository] }
  for (const { name, version } of hooks) {
    names[name] = [...new Set([...(names[name] ?? []), version])]
  }
  await mkdir(aiHome(), { recursive: true })
  const next = { ...approvals, [repository]: names }
  await writeFileSafely(approvalsFile(), `${JSON.stringify(next, undefined, 2)}\n`)
}
