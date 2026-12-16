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
import type { Rendered } from './core/output/render.ts'

import { createTrace } from './core/trace.ts'
import { execute } from './core/run/execute.ts'
import { renderHelp } from './core/output/help.ts'
import { BUILTIN_PLUGINS } from './plugins/index.ts'
import { renderError } from './core/output/error.ts'
import { isEnabled, shouldColor } from './core/io.ts'
import { findRoot, loadConfig } from './core/config.ts'
import { renderOutcomes } from './core/output/render.ts'
import { createRegistry } from './core/registry/create.ts'
import { withConsoleOnStderr } from './core/run/console.ts'
import { createWorkspace } from './core/services/workspace.ts'
import { peekGlobalFlags } from './core/command-line/split.ts'
import { parseCommandLine } from './core/command-line/parse.ts'
import { CliError, cliError, errorMessage } from './core/errors.ts'

/** `argv` 不含 node 和脚本路径 */
export async function run(argv: string[], io: Io): Promise<number> {
  // 报错和调试输出的格式要在解析之前就知道：配置文件写错时还没到解析参数
  const early = peekGlobalFlags(argv)
  const isDebug = early.debug || isEnabled(io.env.RULEO_DEBUG)
  const trace = createTrace(isDebug, io.stderr)
  let rendered: Rendered
  try {
    // 从加载配置开始就接管：ruleo.config.ts 和插件入口打的日志也不能混进 stdout
    rendered = await withConsoleOnStderr(io.stderr, () => dispatch(argv, io, trace))
  } catch (error) {
    rendered = renderError(error, { json: early.json, debug: isDebug })
  }
  // 被中断时不输出：结果不完整，退出码由 bin.ts 按信号给
  if (io.signal.aborted) return rendered.exitCode
  if (rendered.stderr !== '') io.stderr(rendered.stderr)
  if (rendered.stdout !== '') io.stdout(rendered.stdout)
  return rendered.exitCode
}

async function dispatch(argv: string[], io: Io, trace: Trace): Promise<Rendered> {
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
    return { stdout: help, stderr: '', exitCode: 0 }
  }
  const { command, selected, flags } = invocation
  const root = findRoot(cwd, file)
  // 写全名：看得出执行的是哪几条子命令（包括默认的）
  const names = selected.map((runnable) => runnable.name).join('、')
  trace.step(`命令 ${names === '' ? command.name : names}，仓库根目录 ${root}`)

  const isColored = shouldColor(io)
  const environment = {
    io,
    cwd,
    root,
    config: settings,
    flags,
    trace,
    workspace: createWorkspace(root, settings),
    isColored,
  }
  const outcomes = await execute(invocation, environment)
  return renderOutcomes(command, outcomes, flags, { isColored, isDebug: trace.enabled })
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
  const early = peekGlobalFlags(argv)
  const isDebug = early.debug || isEnabled(io.env.RULEO_DEBUG)
  const rendered = renderError(error, { json: early.json, debug: isDebug })
  if (rendered.stderr !== '') io.stderr(rendered.stderr)
  if (rendered.stdout !== '') io.stdout(rendered.stdout)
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
