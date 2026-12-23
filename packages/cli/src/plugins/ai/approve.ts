/**
 * `pnpm ruleo ai approve [名字…]`：看过团队的 hook、会自动执行的 skill 以后同意它，下次 pull 才写进工具。
 *
 * - 终端里逐个列出内容（改过的列出和现在用的差别）再问，默认不同意
 * - 没有终端时要写明 `名字@版本`：同意的是哪一份内容说得清楚，不会同意了没看过的
 * - agent 里一律拒绝：这条命令决定在使用者的机器上执行什么，要使用者自己来
 */

import type { AiJson } from './types.ts'
import type { Pending } from './pending.ts'
import type { AiContext } from './scopes.ts'
import type { Result } from '../../index.ts'
import type { Subject } from './approvals.ts'
import type { approveArguments } from './index.ts'

import { withLock } from './lock.ts'
import { confirm } from './prompt.ts'
import { visible } from './visible.ts'
import { shellWord } from './shell.ts'
import { connectedScopes } from './scopes.ts'
import { idOf, pendingOf } from './pending.ts'
import { subjectName, recordApproval } from './approvals.ts'
import { defineRun, UsageError, ruleoCommand } from '../../index.ts'

export const run = defineRun<typeof approveArguments>(async (context) => {
  const { args, log, mode, terminal } = context
  const connected = await connectedScopes(context.root, args.scope)
  const pending: Pending[] = []
  for (const scope of connected) {
    const found = await pendingOf(context, scope)
    for (const item of found) {
      const isListed = pending.some(
        ({ subject, repo }) => repo === item.repo && idOf(subject) === idOf(item.subject),
      )
      if (!isListed) pending.push(item)
    }
  }
  const asked = select(args.names, pending)
  if (asked.length === 0) return report([], mode)
  if (mode.agent) {
    throw new UsageError(
      `请使用者自己在终端里运行 ${ruleoCommand()} ai approve：下面这些会在使用者的机器上执行命令，agent 不能代为同意。\n\n${listOf(asked)}`,
      { code: 'AI_APPROVE_BY_USER' },
    )
  }
  const approved: Pending[] = []
  for (const item of asked) {
    // 写明了版本就是同意那一份内容，不用再问
    if (args.names.includes(idOf(item.subject))) {
      approved.push(item)
    } else if (terminal === undefined || mode.json) {
      const ids = asked.map(({ subject }) => visible(shellWord(idOf(subject))))
      throw new UsageError(
        `写明要同意的版本：${ruleoCommand()} ai approve ${ids.join(' ')}。没有终端时不能提问。\n\n${listOf(asked)}`,
        { code: 'AI_APPROVE_VERSION_REQUIRED' },
      )
    } else {
      log.info(item.details)
      const { kind, name } = item.subject
      const question =
        kind === 'hook'
          ? `同意运行 ${name}？`
          : `同意使用 skill ${visible(name)}，让它自动执行上面这些？`
      const answer = await confirm(question, context, terminal)
      // 取消：前面已经同意的也不记
      if (answer === undefined) return { ok: false, exitCode: 130 }
      if (answer) approved.push(item)
    }
  }
  if (approved.length > 0) {
    await withLock(context, async () => {
      for (const { subject, repo } of approved) await recordApproval(repo, subject)
    })
  }
  return report(
    asked.map((item) => ({ subject: item.subject, isApproved: approved.includes(item) })),
    mode,
  )
})

function listOf(pending: Pending[]): string {
  return pending.map(({ details }) => details).join('\n\n')
}

/** 写了名字（可以带 @版本）的只处理它们。只写名字时 skill 前面的 `skill:` 可以省 */
function select(names: string[], pending: Pending[]): Pending[] {
  if (names.length === 0) return pending
  const isNamed = (name: string, { subject }: Pending) =>
    [subject.name, subjectName(subject), idOf(subject)].includes(name)
  const unknown = names.filter((name) => pending.every((item) => !isNamed(name, item)))
  if (unknown.length > 0) {
    const ids = pending.map(({ subject }) => visible(idOf(subject))).join('、')
    throw new UsageError(
      `换成还没同意的 hook 或 skill：${ids === '' ? '现在没有' : ids}。没有 ${unknown.join('、')}，或者已经同意过、内容又变了。`,
      { code: 'AI_HOOK_NOT_FOUND' },
    )
  }
  return pending.filter((item) => names.some((name) => isNamed(name, item)))
}

function report(
  results: { subject: Subject; isApproved: boolean }[],
  mode: AiContext['mode'],
): Result {
  const approvalsOfKind = (kind: Subject['kind']) =>
    results
      .filter(({ subject }) => subject.kind === kind)
      .map(({ subject: { name, version }, isApproved }) => ({
        name,
        version,
        approved: isApproved,
      }))
  const data: AiJson = {
    action: 'approve',
    dryRun: false,
    scopes: [],
    hooks: approvalsOfKind('hook'),
    skills: approvalsOfKind('skill'),
  }
  if (mode.json) return { ok: true, data }
  if (results.length === 0) return { ok: true, data, text: '没有要同意的 hook 和 skill。' }
  const lines = results.map(
    ({ subject, isApproved }) => `${isApproved ? '同意了' : '没有同意'} ${visible(idOf(subject))}`,
  )
  if (results.some(({ isApproved }) => isApproved)) {
    lines.push('', `运行 ${ruleoCommand()} ai pull 把同意了的写进工具。`)
  }
  return { ok: true, data, text: lines.join('\n') }
}
