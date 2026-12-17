/**
 * 内核的入口：按顺序串起各阶段，不放逻辑。
 *
 *   读配置（config）→ 注册插件（registry）→ 解析参数（command-line）→ 执行（run）→ 输出（output）
 *
 * 不碰 process：要读的、要写的都经 Io，返回退出码。真实运行时由 bin.ts 调用，测试里由 testing.ts 调用。
 */

import { realpathSync } from 'node:fs'

import type { Io } from './core/io.ts'
import type { Trace } from './core/trace.ts'
import type { Display } from './core/display.ts'
import type { GlobalFlags } from './core/reserved.ts'
import type { Rendered } from './core/output/render.ts'
import type { UpdatesService } from './core/updates/service.ts'

import { createTrace } from './core/trace.ts'
import { execute } from './core/run/execute.ts'
import { createDisplay } from './core/display.ts'
import { renderHelp } from './core/output/help.ts'
import { BUILTIN_PLUGINS } from './plugins/index.ts'
import { renderError } from './core/output/error.ts'
import { findRoot, loadConfig } from './core/config.ts'
import { renderOutcomes } from './core/output/render.ts'
import { createUpdates } from './core/updates/service.ts'
import { createRegistry } from './core/registry/create.ts'
import { withConsoleOnStderr } from './core/run/console.ts'
import { createWorkspace } from './core/services/workspace.ts'
import { peekGlobalFlags } from './core/command-line/split.ts'
import { parseCommandLine } from './core/command-line/parse.ts'
import { CliError, cliError, errorMessage } from './core/errors.ts'
import { isEnabled, shouldColor, isInteractive } from './core/io.ts'

/** 后台检查新版本时运行的命令，和使用者自己检查时是同一条 */
const CHECK_COMMAND = ['self-update', '--check']

interface Dispatched {
  rendered: Rendered
  /** 结果写出去以后才调用：要在它后面补的一段，没有时是 undefined */
  notice?: () => Promise<string | undefined>
}

/** 正在显示的运行状态：`run()` 之外发现错误时（没接住的异常）也要先清掉，再写报错 */
const displays = new WeakMap<Io, Display>()

/** `argv` 不含 node 和脚本路径 */
export async function run(argv: string[], io: Io): Promise<number> {
  // 报错和调试输出的格式要在解析之前就知道：配置文件写错时还没到解析参数
  const format = errorFormat(argv, io)
  const display = createDisplay(io)
  displays.set(io, display)
  // 执行期间往 stderr 写的都经过 display：日志插在运行状态的上面，不会和它叠在一起
  const stderr = display.write
  const trace = createTrace(format.debug, stderr)
  let dispatched: Dispatched
  try {
    // 从加载配置开始就接管：ruleo.config.ts 和插件入口打的日志也不能混进 stdout
    dispatched = await withConsoleOnStderr(stderr, () =>
      dispatch(argv, { ...io, stderr }, { trace, display }),
    )
  } catch (error) {
    dispatched = { rendered: renderError(error, format) }
  }
  const { rendered, notice } = dispatched
  // 被中断时不输出：结果不完整，退出码由 bin.ts 按信号给
  if (io.signal.aborted) {
    display.stop()
    return rendered.exitCode
  }
  write(rendered, io)
  const text = await notice?.()
  if (text !== undefined) io.stderr(`\n${text}\n`)
  return rendered.exitCode
}

interface ErrorFormat {
  json: boolean
  debug: boolean
  isColored: boolean
}

function errorFormat(argv: string[], io: Io): ErrorFormat {
  const { json, debug } = peekGlobalFlags(argv)
  return {
    json,
    debug: debug || isEnabled(io.env.RULEO_DEBUG),
    isColored: shouldColor(io.env, io.stderrTerminal !== undefined),
  }
}

function write({ stdout, stderr }: Rendered, io: Io): void {
  displays.get(io)?.stop()
  if (stderr !== '') io.stderr(stderr)
  if (stdout !== '') io.stdout(stdout)
}

async function dispatch(
  argv: string[],
  io: Io,
  { trace, display }: { trace: Trace; display: Display },
): Promise<Dispatched> {
  // 用真实路径：找到的包路径、pnpm 给出的路径都是解析过软链接的，cwd 不解析就对不上
  const cwd = resolveCwd(io.cwd)
  trace.step(`进到内核，进程已经运行 ${performance.now().toFixed(1)}ms；cwd ${cwd}`)

  const { config, file } = await loadConfig(cwd)
  trace.step(file === undefined ? '没有找到 ruleo.config.ts，只有内置插件' : `配置 ${file}`)
  // 插件注册进 registry；其余的设置经上下文交给插件
  const { plugins = [], ...settings } = config

  const registry = createRegistry(plugins, BUILTIN_PLUGINS)
  trace.step(
    `注册了 ${String(registry.plugins.length)} 个插件、${String(registry.commands.size)} 条命令`,
  )

  const invocation = parseCommandLine(argv, registry)
  if (invocation.kind === 'help') {
    const help = renderHelp(registry, {
      command: invocation.command,
      subcommand: invocation.subcommand,
      json: invocation.flags.json,
    })
    return { rendered: { stdout: help, stderr: '', exitCode: 0 } }
  }
  const { command, selected, flags } = invocation
  const root = findRoot(cwd, file)
  // 写全名：看得出执行的是哪几条子命令（包括默认的）
  const names = selected.map((runnable) => runnable.name).join('、')
  trace.step(`命令 ${names === '' ? command.name : names}，仓库根目录 ${root}`)

  const isColored = shouldColor(io.env, io.stdoutIsTTY)
  const updates = createUpdates(io, cwd)
  const environment = {
    io,
    cwd,
    root,
    config: settings,
    flags,
    trace,
    display,
    workspace: createWorkspace(root, settings),
    updates,
    isColored,
  }
  const outcomes = await execute(invocation, environment)
  return {
    rendered: renderOutcomes(command, outcomes, flags, { isColored, isDebug: trace.enabled }),
    notice: () => noticeUpdate(io, flags, updates, { trace, isColored }),
  }
}

/** 只提示给终端前的人看；出什么错都不影响这条命令 */
async function noticeUpdate(
  io: Io,
  flags: GlobalFlags,
  updates: UpdatesService,
  { trace, isColored }: { trace: Trace; isColored: boolean },
): Promise<string | undefined> {
  const { background } = io
  const isWanted =
    isInteractive(io) &&
    io.stderrTerminal !== undefined &&
    !flags.json &&
    !flags.patch &&
    !isEnabled(io.env.NO_UPDATE_NOTIFIER)
  if (background === undefined || !isWanted || updates.isUsed()) return undefined
  try {
    const { updateNotice } = await import('./core/updates/notice.ts')
    return await updateNotice({
      updates,
      checkInBackground: () => {
        background(CHECK_COMMAND)
      },
      columns: io.terminal?.output.columns,
      isColored,
    })
  } catch (error) {
    trace.step(`没有检查新版本：${errorMessage(error)}`)
    return undefined
  }
}

function resolveCwd(directory: string): string {
  try {
    return realpathSync(directory)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw cliError('CWD_NOT_FOUND', '换到一个存在的目录再运行：当前目录已经被删除或改名了。', {
      cause: error,
    })
  }
}

/** 把 run() 之外发现的错误按同一套格式输出，返回退出码 */
function report(error: unknown, argv: string[], io: Io): number {
  const rendered = renderError(error, errorFormat(argv, io))
  write(rendered, io)
  return rendered.exitCode
}

/**
 * 没被任何 try 接住的异常和 Promise rejection（多半来自插件里没有 await 的 Promise 或定时器）：
 * 和其他报错走同一套输出，退出码 2。由 bin.ts 在进程级别的事件里调用。
 */
export function reportUncaught(error: unknown, argv: string[], io: Io): number {
  const wrapped =
    error instanceof CliError
      ? error
      : cliError(
          'UNCAUGHT',
          `有一个没被接住的异常，多半来自插件里没有 await 的 Promise 或定时器，加 --debug 再运行一次看堆栈：${errorMessage(error)}`,
          { cause: error },
        )
  return report(wrapped, argv, io)
}

/** 命令还没执行完，事件循环就空了：不能当成成功悄悄退出。由 bin.ts 在进程快退出时调用 */
export function reportUnfinished(argv: string[], io: Io): number {
  const error = cliError(
    'PLUGIN_UNFINISHED',
    '命令还没执行完进程就没有事情可做了：检查插件的 run 是不是返回了一个不会结束的 Promise。',
  )
  return report(error, argv, io)
}
