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
import type { Links } from './core/errors.ts'
import type { Config } from './api/plugin.ts'
import type { Display } from './core/display.ts'
import type { GlobalFlags } from './core/reserved.ts'
import type { Rendered } from './core/output/render.ts'
import type { ErrorFormat } from './core/output/error.ts'
import type { Registry } from './core/registry/create.ts'
import type { UpdatesService } from './core/updates/service.ts'

import { createTrace } from './core/trace.ts'
import { execute } from './core/run/execute.ts'
import { createDisplay } from './core/display.ts'
import { renderHelp } from './core/output/help.ts'
import { BUILTIN_PLUGINS } from './plugins/index.ts'
import { renderError } from './core/output/error.ts'
import { createLogger } from './core/run/context.ts'
import { COMPLETE_COMMAND } from './core/reserved.ts'
import { ownPackage } from './core/updates/package.ts'
import { findRoot, loadConfig } from './core/config.ts'
import { renderOutcomes } from './core/output/render.ts'
import { createUpdates } from './core/updates/service.ts'
import { withConsoleOnStderr } from './core/run/console.ts'
import { createWorkspace } from './core/services/workspace.ts'
import { parseCommandLine } from './core/command-line/parse.ts'
import { CliError, cliError, errorMessage } from './core/errors.ts'
import { isEnabled, shouldColor, isInteractive } from './core/io.ts'
import { split, peekGlobalFlags } from './core/command-line/split.ts'
import { lookupCommand, createRegistry } from './core/registry/create.ts'
import { complete, formatCompletion } from './core/command-line/complete.ts'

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
  if (argv[0] === COMPLETE_COMMAND) return completeCommandLine(argv.slice(1), io)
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
    dispatched = { rendered: renderError(error, { ...format, links: linksOf(io) }) }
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

/**
 * 补全脚本在按下 Tab 时调用（`ruleo __complete <词…>`），见 core/command-line/complete.ts。
 * 不显示运行状态、不提示新版本；项目配置读不了时只补内置命令，不报错：补全脚本不显示 stderr
 */
async function completeCommandLine(words: string[], io: Io): Promise<number> {
  const registry = await withConsoleOnStderr(io.stderr, async () => {
    try {
      const { config } = await loadConfig(resolveCwd(io.cwd))
      return createRegistry(config.plugins ?? [], BUILTIN_PLUGINS)
    } catch {
      return createRegistry([], BUILTIN_PLUGINS)
    }
  })
  io.stdout(formatCompletion(complete(words, registry)))
  return 0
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

  const { registry, settings, file, isConfigSkipped } = await loadProject(argv, cwd, io, trace)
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
  const executed = await execute(invocation, environment)
  // 跳过了项目配置时开头打过警告：通过了也是 ⚠，不能看起来和平常一样
  const outcomes = isConfigSkipped
    ? executed.map((outcome) =>
        outcome.status === 'ok' ? { ...outcome, hasWarnings: true } : outcome,
      )
    : executed
  const hasErrors = outcomes.some((outcome) => outcome.status === 'error')
  return {
    rendered: renderOutcomes(command, outcomes, flags, {
      isColored,
      isDebug: trace.enabled,
      links: hasErrors ? linksOf(io) : undefined,
    }),
    notice: () => noticeUpdate(io, flags, updates, { trace, isColored }),
  }
}

interface Project {
  registry: Registry
  /** ruleo.config.ts 里 plugins 以外的设置，经上下文交给插件 */
  settings: Omit<Config, 'plugins'>
  /** 没有配置文件、或跳过了它时是 undefined */
  file: string | undefined
  /** 配置出错、因为命令声明了 standalone 而跳过了它 */
  isConfigSkipped: boolean
}

/**
 * 读 ruleo.config.ts、把插件注册进 registry。要执行的是声明了 standalone 的内置命令时，这一步的错只警告：
 * 只用内置插件、没有项目设置，照常执行。这类命令（create、self-update）用不到项目配置，不能被它挡住：
 * 在还没装依赖的仓库里建项目；全局的 ruleo 太旧、读不懂项目配置时，正要靠 self-update 升级
 */
async function loadProject(argv: string[], cwd: string, io: Io, trace: Trace): Promise<Project> {
  try {
    const { config, file } = await loadConfig(cwd)
    trace.step(file === undefined ? '没有找到 ruleo.config.ts，只有内置插件' : `配置 ${file}`)
    const { plugins = [], ...settings } = config
    return {
      registry: createRegistry(plugins, BUILTIN_PLUGINS),
      settings,
      file,
      isConfigSkipped: false,
    }
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    const registry = createRegistry([], BUILTIN_PLUGINS)
    const command = standaloneCommand(argv, registry)
    if (command === undefined) throw error
    createLogger(io, { isDebug: trace.enabled }).warn(
      `${command} 不依赖项目配置，这次跳过它照常执行；别的命令要先处理好：${error.message}`,
    )
    trace.step('项目配置出错，只用内置插件')
    return {
      registry,
      settings: {},
      file: undefined,
      isConfigSkipped: true,
    }
  }
}

/** 要执行的命令是声明了 standalone 的内置命令时，返回它的命令名。命令行写错了不算：交给后面照常报错 */
function standaloneCommand(argv: string[], builtins: Registry): string | undefined {
  let command: string | undefined
  try {
    command = split(argv).command
  } catch {
    return undefined
  }
  if (command === undefined) return undefined
  // 写的可能是别名（ruleo up）：按注册表认出命令名，再看它的声明
  const name = lookupCommand(builtins, command)?.name
  if (name === undefined) return undefined
  const isStandalone = BUILTIN_PLUGINS.some(
    (plugin) => plugin.commands?.[name]?.standalone === true,
  )
  return isStandalone ? name : undefined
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

/** 只在出错时读：每条命令都读一遍 package.json 不值得 */
function linksOf(io: Io): Links {
  return io.links ?? ownPackage().links
}

/** 把 run() 之外发现的错误按同一套格式输出，返回退出码 */
function report(error: unknown, argv: string[], io: Io): number {
  const rendered = renderError(error, { ...errorFormat(argv, io), links: linksOf(io) })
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
