/**
 * `pnpm ruleo ai approve [hook…]`：看过团队的 hook 以后同意它，下次 pull 才写进工具。
 *
 * - 终端里逐个列出内容（改过的列出和上次同意的差别）再问，默认不同意
 * - 没有终端时要写明 `名字@版本`：同意的是哪一份内容说得清楚，不会同意了没看过的
 * - agent 里一律拒绝：这条命令决定在使用者的机器上执行什么，要使用者自己来
 */

import path from 'node:path'

import type { AiJson } from './types.ts'
import type { TeamHook } from './hooks.ts'
import type { Result } from '../../index.ts'
import type { approveArguments } from './index.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { TOOLS } from './tools.ts'
import { withLock } from './lock.ts'
import { readTeam } from './team.ts'
import { confirm } from './prompt.ts'
import { readState } from './state.ts'
import { compareFiles } from './git.ts'
import { distribute } from './roles.ts'
import { hookDirectory } from './hooks.ts'
import { defineRun, UsageError } from '../../index.ts'
import { approvalsOf, recordApprovals } from './approvals.ts'
import { activeTools, connectedScopes, requireTeamRepository } from './scopes.ts'

interface PendingHook {
  hook: TeamHook
  /** 哪个团队仓库的 */
  repo: string
  /** 给人看的说明 */
  details: string
}

export const run = defineRun<typeof approveArguments>(async (context) => {
  const { args, log, mode, terminal } = context
  const connected = await connectedScopes(context.root, args.scope)
  const pending: PendingHook[] = []
  for (const scope of connected) {
    const found = await pendingHooks(context, scope)
    for (const item of found) {
      const isListed = pending.some(
        ({ hook, repo }) => repo === item.repo && idOf(hook) === idOf(item.hook),
      )
      if (!isListed) pending.push(item)
    }
  }
  const asked = selectHooks(args.hooks, pending)
  if (asked.length === 0) return report([], mode)
  if (mode.agent) {
    throw new UsageError(
      `请使用者自己在终端里运行 pnpm ruleo ai approve：这些 hook 会在使用者的机器上执行命令，agent 不能代为同意。\n\n${listOf(asked)}`,
      { code: 'AI_APPROVE_BY_USER' },
    )
  }
  const approved: PendingHook[] = []
  for (const item of asked) {
    // 写明了版本就是同意那一份内容，不用再问
    if (args.hooks.includes(idOf(item.hook))) {
      approved.push(item)
    } else if (terminal === undefined || mode.json) {
      throw new UsageError(
        `写明要同意的版本：pnpm ruleo ai approve ${asked.map(({ hook }) => idOf(hook)).join(' ')}。没有终端时不能提问。\n\n${listOf(asked)}`,
        { code: 'AI_APPROVE_VERSION_REQUIRED' },
      )
    } else {
      log.info(item.details)
      const answer = await confirm(`同意运行 ${item.hook.name}？`, context, terminal)
      // 取消：前面已经同意的也不记
      if (answer === undefined) return { ok: false, exitCode: 130 }
      if (answer) approved.push(item)
    }
  }
  if (approved.length > 0) {
    await withLock(async () => {
      for (const { hook, repo } of approved) await recordApprovals(repo, [hook])
    })
  }
  return report(
    asked.map(({ hook }) => ({ hook, isApproved: approved.some((item) => item.hook === hook) })),
    mode,
  )
})

function idOf({ name, version }: TeamHook): string {
  return `${name}@${version}`
}

function listOf(pending: PendingHook[]): string {
  return pending.map(({ details }) => details).join('\n\n')
}

/** 这个范围里要写给在用的工具、但还没同意的 */
async function pendingHooks(context: AiContext, scope: ConnectedScope): Promise<PendingHook[]> {
  const { location, config } = scope
  const repository = requireTeamRepository(scope)
  const team = await readTeam(repository)
  const { content } = distribute(team, config.roles ?? [])
  const tools = activeTools(config)
  const isApproved = await approvalsOf(config.repo)
  const state = await readState(location)
  const pending: PendingHook[] = []
  for (const hook of content.hooks) {
    const receivers = tools.filter(
      (tool) =>
        hook.tools?.includes(tool) !== false &&
        TOOLS[tool].hooks.events[hook.event] !== undefined &&
        (hook.matcher === undefined || hook.matcher[tool] !== undefined),
    )
    if (receivers.length === 0 || isApproved(hook)) continue
    const installed = Object.values(state.hooks).find((records) => records[hook.name] !== undefined)
    const version = installed?.[hook.name]?.version
    const difference =
      version === undefined
        ? undefined
        : await compareFiles(
            hookDirectory(hook.name, version),
            path.join(repository, hook.origin),
            context,
          )
    const names = receivers.map((tool) => {
      const matcher = hook.matcher?.[tool]
      return matcher === undefined ? TOOLS[tool].label : `${TOOLS[tool].label}（${matcher}）`
    })
    const scripts = [...hook.files].map(([file]) => file).filter((file) => file !== 'hook.json')
    const lines = [
      `hook ${idOf(hook)}${difference === undefined ? '' : '（内容变了）'}：${visible(hook.description)}`,
      `  什么时候  ${hook.event}，${names.join('、')}`,
      `  命令      ${hook.command}`,
      ...scripts.map((file) => `  脚本      ${path.join(repository, hook.origin, file)}`),
      ...(difference === undefined ? [] : ['', visible(difference)]),
    ]
    pending.push({ hook, repo: config.repo, details: lines.join('\n') })
  }
  return pending
}

/** 控制字符写成看得见的样子：不能让内容里的转义序列在终端里把自己藏起来 */
function visible(text: string): string {
  return text.replaceAll(/[^\P{Cc}\n\t]/gu, (char) => {
    const code = char.codePointAt(0) ?? 0
    return String.raw`\x${code.toString(16).padStart(2, '0')}`
  })
}

/** 写了名字（可以带 @版本）的只处理它们 */
function selectHooks(names: string[], pending: PendingHook[]): PendingHook[] {
  if (names.length === 0) return pending
  const isNamed = (name: string, { hook }: PendingHook) => name === hook.name || name === idOf(hook)
  const unknown = names.filter((name) => pending.every((item) => !isNamed(name, item)))
  if (unknown.length > 0) {
    const ids = pending.map(({ hook }) => idOf(hook)).join('、')
    throw new UsageError(
      `换成还没同意的 hook：${ids === '' ? '现在没有' : ids}。没有 ${unknown.join('、')}，或者已经同意过、内容又变了。`,
      { code: 'AI_HOOK_NOT_FOUND' },
    )
  }
  return pending.filter((item) => names.some((name) => isNamed(name, item)))
}

function report(hooks: { hook: TeamHook; isApproved: boolean }[], mode: AiContext['mode']): Result {
  const data: AiJson = {
    action: 'approve',
    dryRun: false,
    scopes: [],
    hooks: hooks.map(({ hook: { name, version }, isApproved }) => ({
      name,
      version,
      approved: isApproved,
    })),
  }
  if (mode.json) return { ok: true, data }
  if (hooks.length === 0) return { ok: true, data, text: '没有要同意的 hook。' }
  const lines = hooks.map(
    ({ hook, isApproved }) => `${isApproved ? '同意了' : '没有同意'} ${idOf(hook)}`,
  )
  if (hooks.some(({ isApproved }) => isApproved)) {
    lines.push('', '运行 pnpm ruleo ai pull 把同意了的写进工具。')
  }
  return { ok: true, data, text: lines.join('\n') }
}
