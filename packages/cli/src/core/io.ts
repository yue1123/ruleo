/**
 * 内核和进程之间的接口：内核不直接读 process，要用的都从这里拿。
 * 真实运行时由 src/bin.ts 接到进程上，测试里由 src/testing.ts 接到内存里的字符串上。
 */

import type { Self, Terminal, Foreground } from '../api/context.ts'

export interface Io {
  cwd: string
  env: Readonly<Record<string, string | undefined>>
  /** 这个 ruleo 自己在哪（见 Context 的 self） */
  self: Self
  /** stdin 和 stdout 都接着终端时才有 */
  terminal: Terminal | undefined
  /** stdout 接着终端：结果是给人看的，可以上色（stdin 接着管道也不影响） */
  stdoutIsTTY: boolean
  /** Ctrl+C 或进程被终止时触发 */
  signal: AbortSignal
  /** 这次运行的结果，整个运行只写一次 */
  stdout: (text: string) => void
  /** 日志、调试信息和报错，随时写 */
  stderr: (text: string) => void
  /** 把终端交给子进程，等它退出（见 Context 的 foreground） */
  foreground: Foreground
}

/** 环境变量算不算打开：没设、空字符串、0、false 都算没开 */
export function isEnabled(value: string | undefined): boolean {
  return value !== undefined && !['', '0', 'false'].includes(value.toLowerCase())
}

/** 由 agent 运行。和 @ruleo/lefthook-config 的 risky-paths 用同一组环境变量 */
export function isAgent(environment: Io['env']): boolean {
  return isEnabled(environment.AI_AGENT) || isEnabled(environment.CLAUDECODE)
}

/**
 * 文字输出要不要上色：只在人对着终端看的时候上。
 * stdout 接着管道或文件、由 agent 运行时不上色（颜色码对程序和模型都是干扰）。
 * 环境变量按通行的约定：`FORCE_COLOR` 写了就听它的（0 / false 是关），`NO_COLOR` 非空、`TERM=dumb` 是关。
 */
export function shouldColor({ env, stdoutIsTTY }: Io): boolean {
  const forced = env.FORCE_COLOR
  if (forced !== undefined && forced !== '') return isEnabled(forced)
  if ((env.NO_COLOR ?? '') !== '' || env.TERM === 'dumb') return false
  return stdoutIsTTY && !isAgent(env)
}
