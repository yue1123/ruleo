/**
 * `ruleo ai pull --background`：自动同步在后台运行的那一次（由 launcher.ts 的脚本启动）。
 *
 * 和手动 pull 做一样的事，区别是：
 * - 出什么错都正常结束，警告和结果写进 ~/.ruleo/ai/auto-sync.log
 * - 刚拉取过就不再拉；先拿锁再看，几个会话同时启动时只有第一个真的去拉
 * - 不写新增的、改过的本地 MCP 服务（stdio）：它是会在机器上执行的命令，等使用者自己 pull
 * - 有时间限制：网络卡住时不会一直占着锁
 */

import type { Scope } from './tools.ts'
import type { AiContext } from './scopes.ts'
import type { Result } from '../../index.ts'

import { withLock } from './lock.ts'
import { UsageError } from '../../index.ts'
import { synchronize } from './synchronize.ts'
import { autoSyncTools, connectedScopes } from './scopes.ts'
import { appendLog, recordSync, isRecentlySynced } from './sync-log.ts'

/** 一次最多跑多久（毫秒） */
const TIME_LIMIT = 60_000

export async function pullInBackground(
  context: AiContext,
  scope: Scope | undefined,
): Promise<Result> {
  const messages: string[] = []
  try {
    await synchronizeDue(context, scope, messages)
  } catch (error) {
    // 这个目录没有接入：几个 worktree 共用主检出里的 hook，没接入的那些也会运行到这里
    if (!(error instanceof UsageError && error.code === 'AI_NOT_INITIALIZED')) {
      messages.push(`没有同步：${reasonOf(error)}`)
    }
  }
  try {
    await appendLog(messages)
  } catch {
    // 日志写不进去（磁盘满了、没有权限）：没有别的地方可以说了
  }
  // 设了 exitCode 内核就不输出状态行：后台那次什么都不该输出
  return { ok: true, exitCode: 0 }
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  return error.name === 'TimeoutError' ? '一分钟还没有拉完，这次不等了' : error.message
}

async function synchronizeDue(
  context: AiContext,
  scope: Scope | undefined,
  messages: string[],
): Promise<void> {
  const collect = (message: string) => {
    messages.push(message)
  }
  const quiet: AiContext = {
    ...context,
    // 没有人能回答：要密码时直接失败，不弹出窗口
    env: {
      ...context.env,
      GIT_ASKPASS: 'true',
      SSH_ASKPASS_REQUIRE: 'never',
      GCM_INTERACTIVE: 'never',
    },
    log: { debug: () => {}, info: () => {}, warn: collect },
    progress: async (_, task) => await task(() => {}),
    signal: AbortSignal.any([context.signal, AbortSignal.timeout(TIME_LIMIT)]),
  }
  const connected = await connectedScopes(context.root, scope)
  for (const { location, config } of connected) {
    if (autoSyncTools(config).length === 0 || (await isRecentlySynced(location))) continue
    await withLock(quiet, async () => {
      if (await isRecentlySynced(location)) return
      try {
        const { issues = [], text = '' } = await synchronize(quiet, {
          action: 'pull',
          scope: location.scope,
          isForced: false,
          isDryRun: false,
          isBackground: true,
        })
        messages.push(...issues.map(({ file = '', message }) => `${file}：${message}`), text)
      } catch (error) {
        await recordSync(location, false)
        throw error
      }
    })
  }
}
