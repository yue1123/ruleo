/** 建 `run` 拿到的上下文。除了 args 和 options，其余都是整次运行共用的同一份 */

import type { Io } from '../io.ts'
import type { Trace } from '../trace.ts'
import type { Display } from '../display.ts'
import type { GlobalFlags } from '../reserved.ts'
import type { ProjectConfig } from '../../api/plugin.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type {
  Bugs,
  Mode,
  Logger,
  Updates,
  Progress,
  ContextOf,
  Workspace,
} from '../../api/context.ts'

import { statusMark, createPaint } from '../status.ts'
import { isAgent, shouldColor, isInteractive } from '../io.ts'

/** 一次运行里不变的东西 */
export interface Environment {
  io: Io
  cwd: string
  root: string
  /** ruleo.config.ts 里 plugins 以外的设置 */
  config: ProjectConfig
  flags: GlobalFlags
  trace: Trace
  display: Display
  workspace: Workspace
  updates: Updates
  bugs: Bugs
  /** 文字输出上不上色：一次运行只判断一次，状态行和各条的正文用同一个结果 */
  isColored: boolean
}

function createMode({ io, flags, trace, isColored }: Environment): Mode {
  return {
    json: flags.json,
    patch: flags.patch,
    debug: trace.enabled,
    interactive: isInteractive(io),
    agent: isAgent(io.env),
    // --json 里的 text 是给程序读的，--patch 不输出 text：都不带颜色码
    color: !flags.json && !flags.patch && isColored,
  }
}

interface LoggerOptions {
  isDebug: boolean
  /** 写在每行日志前面：几条子命令同时跑时，要看得出是谁说的 */
  label?: string | undefined
  onWarn?: () => void
}

export function createLogger(io: Io, { isDebug, label, onWarn }: LoggerOptions): Logger {
  // 终端里警告前面是黄色的符号，和状态行一套；不能上色时写出「警告」，单靠符号不好认、也不好搜
  const isColored = shouldColor(io.env, io.stderrTerminal !== undefined)
  const warning = isColored ? `${statusMark('warning', createPaint(true))} ` : '警告：'
  const prefix = label === undefined ? '' : `[${label}] `
  const write = (message: string): void => {
    io.stderr(`${prefix}${message}\n`)
  }
  return {
    info: write,
    warn: (message) => {
      onWarn?.()
      write(`${warning}${message}`)
    },
    debug: (message) => {
      if (isDebug) write(message)
    },
  }
}

export function createContext(
  environment: Environment,
  target: {
    args: ArgumentValues
    options: unknown
    label: string | undefined
    progress: Progress
    onWarn: () => void
  },
): ContextOf<ArgumentValues, unknown> {
  const { io, cwd, root, config, trace, display, workspace, updates, bugs } = environment
  const { label, progress, onWarn } = target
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
    log: createLogger(io, { isDebug: trace.enabled, label, onWarn }),
    progress,
    signal: io.signal,
    workspace,
    updates,
    bugs,
    // CI 和 agent 里接着终端也不给：插件只看有没有终端，和 mode.interactive 不会对不上
    terminal: mode.interactive ? io.terminal : undefined,
    foreground: (...parameters) => display.pauseWhile(() => io.foreground(...parameters)),
  }
}
