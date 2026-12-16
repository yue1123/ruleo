/**
 * 同意过的 hook 和会自动执行的 skill，记在 `~/.ruleo/ai/approvals.json`：团队仓库 → 名字 → 同意过的版本。
 * hook 直接用名字，skill 前面加 `skill:`：hook 名里不能有冒号，两边不会混。
 *
 * 它们会在每个成员的机器上执行命令，所以每个版本都要成员自己看过、同意过才写进工具；
 * 内容（命令、事件、matcher、脚本的任何一个字节）变了就是新版本，要重新同意。
 * 按团队仓库记而不是按项目：同一份内容在一个 worktree 里同意过，别的 worktree 不用再问。
 */

import path from 'node:path'
import { rm, readFile } from 'node:fs/promises'

import { aiHome } from './state.ts'
import { writeJson } from './files.ts'
import { UsageError } from '../../index.ts'

type Approvals = Record<string, Record<string, string[]>>

/** 要同意的一份内容 */
export interface Subject {
  kind: 'hook' | 'skill'
  name: string
  version: string
}

/** 记在文件里、写在命令里的名字 */
export function subjectName({ kind, name }: Subject): string {
  return kind === 'hook' ? name : `skill:${name}`
}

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

/** 返回判断一份内容同意过没有的函数 */
export async function approvalsOf(repository: string): Promise<(subject: Subject) => boolean> {
  const approvals = await readApprovals()
  return (subject) =>
    approvals[repository]?.[subjectName(subject)]?.includes(subject.version) === true
}

/** 忘掉这个团队仓库的：没有哪个范围再接入它时，以后重新接入要重新同意 */
export async function forgetApprovals(repository: string): Promise<void> {
  const approvals = await readApprovals()
  if (approvals[repository] === undefined) return
  const { [repository]: _removed, ...rest } = approvals
  await (Object.keys(rest).length === 0
    ? rm(approvalsFile(), { force: true })
    : writeJson(approvalsFile(), rest))
}

export async function recordApproval(repository: string, subject: Subject): Promise<void> {
  const approvals = await readApprovals()
  const names = approvals[repository]
  const name = subjectName(subject)
  const versions = [...new Set([...(names?.[name] ?? []), subject.version])]
  await writeJson(approvalsFile(), { ...approvals, [repository]: { ...names, [name]: versions } })
}
