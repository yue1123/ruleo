/**
 * 测试用的入口（`@ruleo/cli/testing`）：不起进程，在当前进程里运行 CLI 或单个命令，可以直接打断点。
 *
 * - `runCli`：走完整的流程（读配置、注册、解析、执行、输出），拿到退出码和输出。测内核和整条命令行用
 * - `runCommand`：只执行插件的一条命令或子命令，上下文是假的。插件作者测自己的 `run` 用
 */

import path from 'node:path'
import { spawn } from 'node:child_process'

import type { Io } from './core/io.ts'
import type { Result } from './api/command.ts'
import type { ArgumentValues } from './api/arguments.ts'
import type { Plugin, ProjectConfig } from './api/plugin.ts'
import type {
  Bugs,
  Mode,
  Self,
  Updates,
  Progress,
  Terminal,
  WorkspacePackage,
} from './api/context.ts'

import { run } from './main.ts'
import { NO_LINKS } from './core/errors.ts'
import { invoke } from './core/run/invoke.ts'
import { createTrace } from './core/trace.ts'
import { createLogger } from './core/run/context.ts'
import { createBugs } from './core/services/bugs.ts'
import { spawnTarget, childExitCode } from './spawn.ts'
import { affectedBy } from './core/services/affected.ts'
import { withConsoleOnStderr } from './core/run/console.ts'
import { createUpdates, bugEnvironment } from './core/updates/service.ts'
import { findPackage, createWorkspace } from './core/services/workspace.ts'

export interface CliRun {
  exitCode: number
  stdout: string
  stderr: string
}

export interface RunCliOptions {
  /** 默认是当前进程的 cwd */
  cwd?: string
  /** 默认是空的：不受运行测试的环境影响（CI、agent 等环境变量） */
  env?: Record<string, string | undefined>
  /** 默认没有终端；测「接着终端」的情况时传一对流 */
  terminal?: Terminal
  /** 默认 false。true 时文字输出带颜色（`mode.color`），和 `terminal` 分开：测交互的用例不会因此多出颜色码 */
  stdoutIsTTY?: boolean
  /** 默认没有。给了就当作 stderr 接着这么大的终端：`stderr` 里会有运行中的显示（光标移动）和颜色 */
  stderrTerminal?: { columns: number; rows: number }
  signal?: AbortSignal
  /** `context.self`，默认是当前的 Node 和空的脚本路径 */
  self?: Self
  /** 提示里的命令前缀（`ruleoCommand()`），默认 `pnpm ruleo`；测只有全局安装时的提示，写 `ruleo` */
  command?: string
  /**
   * ruleo 自己的地址：`homepage` 是文档站，报错的文档链接接在它后面；`issues` 是仓库地址，`ruleo bug` 用。
   * 默认都没有，和包里的 package.json 无关
   */
  links?: { homepage?: string; issues?: string }
}

/** `argv` 是命令名和参数，如 `['check', '--json']` */
export async function runCli(argv: string[], options: RunCliOptions = {}): Promise<CliRun> {
  const output = { stdout: '', stderr: '' }
  const stdout = (text: string): void => {
    output.stdout += text
  }
  const stderr = (text: string): void => {
    output.stderr += text
  }
  const io: Io = {
    ...testIo(options, stdout, stderr),
    terminal: options.terminal,
    ...(options.command !== undefined && { command: options.command }),
    stdoutIsTTY: options.stdoutIsTTY ?? false,
    stderrTerminal: options.stderrTerminal,
    links: { ...NO_LINKS, ...options.links },
  }
  const exitCode = await run(argv, io)
  return { exitCode, ...output }
}

export interface RunCommandOptions {
  /** 已经解析好的参数，键是声明里的名字；几条子命令共用命令的参数时，写的是那一份 */
  args?: Record<string, unknown>
  /** 默认是当前进程的 cwd */
  cwd?: string
  /** 默认和 cwd 相同 */
  root?: string
  /** `context.config`：`ruleo.config.ts` 里 plugins 以外的设置，默认是 `{}`。不经过内核的校验 */
  config?: ProjectConfig
  /** 没写的都是 false */
  mode?: Partial<Mode>
  /** `context.env`，默认是空的 */
  env?: Record<string, string | undefined>
  /** `context.self`，默认是当前的 Node 和空的脚本路径 */
  self?: Self
  signal?: AbortSignal
  /** 假的包列表；不写时从 root 读真实的 */
  packages?: (Partial<WorkspacePackage> & Pick<WorkspacePackage, 'dir' | 'name'>)[]
  /**
   * 假的「这次改动的文件」（相对 root），和 `packages` 一起用：`workspace.affected()` 按它算影响到的包，不碰 git。
   * 不写时 `affected()` 当作什么都没改
   */
  changedFiles?: string[]
  /** 假的 `context.updates`，只写用到的几个 */
  updates?: Partial<Updates>
  /** 假的 `context.bugs`，只写用到的几个；不写的读真实的（家目录下的 ~/.ruleo/bugs/） */
  bugs?: Partial<Bugs>
  /** 假的终端（一对流），测提问用；`mode.interactive` 是 true 时才交给 `run`，和真实运行时一样 */
  terminal?: Terminal
}

export interface CommandRun {
  result: Result
  /** `context.log` 和 console 写出的每一行；`foreground` 起的子进程的输出也在这里，按收到的块记 */
  logs: string[]
}

/**
 * 执行插件的一条命令或子命令，名字和命令行上一样：`命令`、`命令 子命令`（往别的命令里加的也是，如 `check i18n-keys`）。
 * `plugin` 是调用工厂得到的，选项随它带进来：
 * `runCommand(deploy({ target: 'staging' }), 'deploy:preview', { args: { app: 'web' } })`。
 * `run` 抛出的异常和内核真实运行时一样，包成带 code 的报错再抛出。
 */
export async function runCommand(
  plugin: Plugin,
  name: string,
  options: RunCommandOptions = {},
): Promise<CommandRun> {
  const { load, canSetExitCode } = findRun(plugin, name)
  const logs: string[] = []
  const log = (text: string): void => {
    logs.push(text.replace(/\n$/u, ''))
  }
  // 单个命令没有 stdout：结果就是返回值，子进程的输出也记进日志
  const io = testIo(options, log, log)
  const { cwd, env, self, signal, foreground } = io
  const terminal = options.mode?.interactive === true ? options.terminal : undefined
  const root = options.root ?? cwd
  const packages = options.packages?.map((item) => ({
    path: path.join(root, item.dir),
    manifest: {},
    scripts: {},
    scriptInfo: {},
    dependencies: [],
    framework: undefined,
    ...item,
  }))
  const workspace =
    packages === undefined
      ? createWorkspace(root, options.config)
      : {
          packages: () => Promise.resolve(packages),
          packageOf: (file: string) => Promise.resolve(findPackage(root, packages, file)),
          affected: () => {
            const files = options.changedFiles ?? []
            return Promise.resolve({ base: 'HEAD', files, ...affectedBy(packages, files) })
          },
          scriptInfoProblems: () => Promise.resolve([]),
        }
  const updates = { ...createUpdates(io, cwd), ...options.updates }
  const context = {
    // 测试里给的是解析好的值，不再按声明校验
    args: (options.args ?? {}) as ArgumentValues,
    options: plugin.options,
    cwd,
    root,
    config: options.config ?? {},
    env,
    self,
    mode: {
      json: false,
      patch: false,
      debug: false,
      interactive: false,
      agent: false,
      color: false,
      ...options.mode,
    },
    log: createLogger(io, { isDebug: options.mode?.debug ?? false }),
    // 没有终端：只执行任务，和真实运行时接着管道一样
    progress: (async (_, task) => await task(() => {})) satisfies Progress,
    signal,
    workspace,
    updates,
    bugs: {
      ...createBugs({
        links: () => NO_LINKS,
        environment: () => bugEnvironment(self.script, cwd),
      }),
      ...options.bugs,
    },
    terminal,
    foreground,
  }
  const runnable = {
    name,
    plugin: plugin.name,
    description: '',
    run: load,
    options: plugin.options,
  }
  const { result } = await withConsoleOnStderr(log, () =>
    invoke(runnable, context, createTrace(false, io.stderr), { canSetExitCode }),
  )
  return { result, logs }
}

/** 两个入口共用的默认值：不接终端，环境变量是空的 */
function testIo(
  options: Pick<RunCliOptions, 'cwd' | 'env' | 'self' | 'signal'>,
  stdout: (text: string) => void,
  stderr: (text: string) => void,
): Io {
  return {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? {},
    self: options.self ?? { node: process.execPath, script: '' },
    signal: options.signal ?? new AbortController().signal,
    terminal: undefined,
    stdoutIsTTY: false,
    stderrTerminal: undefined,
    stdout,
    stderr,
    foreground: pipedForeground(stdout, stderr),
  }
}

/**
 * 测试里没有终端可交：用管道起子进程，输出交给 `stdout` / `stderr`，退出码和真实运行时一样算。
 * 环境变量用当前进程的（io.env 在测试里默认是空的，子进程会找不到命令）
 */
function pipedForeground(
  stdout: (text: string) => void,
  stderr: (text: string) => void,
): Io['foreground'] {
  return (command, parameters, { cwd }) =>
    new Promise((resolve, reject) => {
      const target = spawnTarget(command, parameters, {
        platform: process.platform,
        environment: process.env,
      })
      const child = spawn(target.command, target.parameters, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsVerbatimArguments: target.windowsVerbatimArguments,
      })
      child.stdout.setEncoding('utf8').on('data', stdout)
      child.stderr.setEncoding('utf8').on('data', stderr)
      child.on('error', reject)
      child.on('close', (code, signal) => {
        resolve(childExitCode(code, signal))
      })
    })
}

interface Candidate {
  name: string
  load: () => Promise<unknown>
  canSetExitCode: boolean
}

function findRun(plugin: Plugin, name: string): Candidate {
  const candidates: Candidate[] = []
  const add = (
    candidate: string,
    { run }: { run?: () => Promise<unknown> },
    canSetExitCode: boolean,
  ): void => {
    if (run !== undefined) candidates.push({ name: candidate, load: run, canSetExitCode })
  }
  const commands = Object.entries(plugin.commands ?? {})
  for (const [command, declaration] of commands) {
    add(command, declaration, true)
    const subcommands = Object.entries(declaration.subcommands ?? {})
    for (const [shortName, subcommand] of subcommands) {
      add(`${command} ${shortName}`, subcommand, declaration.multiple !== true)
    }
  }
  const extensions = Object.entries(plugin.subcommands ?? {})
  for (const [command, subcommands] of extensions) {
    // 能往里加的命令都是一次可以执行几条的
    for (const [shortName, subcommand] of Object.entries(subcommands)) {
      add(`${command} ${shortName}`, subcommand, false)
    }
  }

  const found = candidates.find((candidate) => candidate.name === name)
  if (found !== undefined) return found
  const available = candidates.map((candidate) => candidate.name).join('、')
  throw new Error(
    `插件「${plugin.name}」里没有 ${name} 这条命令或子命令，可以执行的有：${available === '' ? '（没有）' : available}。`,
  )
}
