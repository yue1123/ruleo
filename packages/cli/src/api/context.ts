/** `run` 拿到的上下文：这次调用的信息、通道和仓库。只放内核本来就知道、或多个单项要共用一份的东西 */

import type { ArgumentsSpec, InferArguments } from './arguments.ts'

/** 这次运行的方式：决定要不要算 `text` / `patch`、能不能提问 */
export interface Mode {
  /** `--json`：结果给程序读 */
  json: boolean
  /** `--patch`：只要各项给出的改法 */
  patch: boolean
  /** `--debug` 或 `RULEO_DEBUG=1` */
  debug: boolean
  /** 接着终端，而且不是 CI 和 agent：可以提问 */
  interactive: boolean
  /** 由 agent 运行（环境变量 `AI_AGENT`、`CLAUDECODE`） */
  agent: boolean
}

/** 写到 stderr，不影响 stdout 里的结果 */
export interface Logger {
  info: (message: string) => void
  warn: (message: string) => void
  /** 只在 `--debug` 时输出 */
  debug: (message: string) => void
}

export interface WorkspacePackage {
  /** package.json 的 name；没写时是 `dir` */
  name: string
  /** 相对仓库根目录，用 `/` 分隔；根目录是 `.` */
  dir: string
  /** 绝对路径 */
  path: string
  /** 解析后的 package.json */
  manifest: Record<string, unknown>
  scripts: Record<string, string>
  /** 用 `workspace:` 依赖了哪些本地包（包名） */
  dependencies: string[]
}

/** 仓库里的包。第一次调用才读，一次运行只读一次，多个单项共用 */
export interface Workspace {
  /** 所有包，根目录排第一个，其余按目录排序；不是 monorepo 时只有根目录 */
  packages: () => Promise<WorkspacePackage[]>
  /** 文件属于哪个包；相对路径按仓库根目录算，不在仓库里时是 undefined */
  packageOf: (file: string) => Promise<WorkspacePackage | undefined>
}

/**
 * 上下文的形状，`args` 的类型直接给出。插件一侧用下面的 `Context<声明, 选项>`；
 * 分成两层是为了让类型检查比较的是推出来的 `args`，而不是声明本身。
 */
export interface ContextOf<Values, Options> {
  /** 声明过的参数；单项拿到的是所在组命令的参数 */
  args: Values
  /** `ruleo.config.ts` 里传给这个插件的选项 */
  options: Options
  /** 在哪个目录运行的 */
  cwd: string
  /** 仓库根目录：`ruleo.config.ts` 所在的目录 */
  root: string
  mode: Mode
  log: Logger
  /** Ctrl+C 或进程被终止时触发：传给子进程和请求，让它们一起停 */
  signal: AbortSignal
  workspace: Workspace
}

/** `run` 拿到的上下文：`Context<typeof deployArguments, DeployOptions>` */
export type Context<Arguments extends ArgumentsSpec = ArgumentsSpec, Options = unknown> = ContextOf<
  InferArguments<Arguments>,
  Options
>
