/** 建 `run` 拿到的上下文。除了 args 和 options，其余都是整次运行共用的同一份 */

import type { Io } from '../io.ts'
import type { Trace } from '../trace.ts'
import type { GlobalFlags } from '../reserved.ts'
import type { ProjectConfig } from '../../api/plugin.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { Mode, Logger, ContextOf, Workspace } from '../../api/context.ts'

import { isAgent, isEnabled } from '../io.ts'

/** 一次运行里不变的东西 */
export interface Environment {
  io: Io
  cwd: string
  root: string
  /** ruleo.config.ts 里 plugins 以外的设置 */
  config: ProjectConfig
  flags: GlobalFlags
  trace: Trace
  workspace: Workspace
  /** 文字输出上不上色：一次运行只判断一次，状态行和各条的正文用同一个结果 */
  isColored: boolean
}

function createMode({ io, flags, trace, isColored }: Environment): Mode {
  const agent = isAgent(io.env)
  return {
    json: flags.json,
    patch: flags.patch,
    debug: trace.enabled,
    interactive: io.terminal !== undefined && !agent && !isEnabled(io.env.CI),
    agent,
    // --json 里的 text 是给程序读的，--patch 不输出 text：都不带颜色码
    color: !flags.json && !flags.patch && isColored,
  }
}

/** `label` 写在每行日志前面：几条子命令同时跑时，要看得出是谁说的 */
export function createLogger(io: Io, isDebug: boolean, label?: string): Logger {
  const prefix = label === undefined ? '' : `[${label}] `
  const write = (message: string): void => {
    io.stderr(`${prefix}${message}\n`)
  }
  return {
    info: write,
    warn: (message) => {
      write(`警告：${message}`)
    },
    debug: (message) => {
      if (isDebug) write(message)
    },
  }
}

export function createContext(
  environment: Environment,
  target: { args: ArgumentValues; options: unknown; label: string | undefined },
): ContextOf<ArgumentValues, unknown> {
  const { io, cwd, root, config, trace, workspace } = environment
  const mode = createMode(environment)
  return {
    args: target.args,
    options: target.options,
    cwd,
    root,
    config,
    env: io.env,
    self: io.self,
    mode,
    log: createLogger(io, trace.enabled, target.label),
    signal: io.signal,
    workspace,
    // CI 和 agent 里接着终端也不给：插件只看有没有终端，和 mode.interactive 不会对不上
    terminal: mode.interactive ? io.terminal : undefined,
    foreground: io.foreground,
  }
}
