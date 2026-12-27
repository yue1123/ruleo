/** `run` 拿到的上下文：这次调用的信息、通道和仓库。只放内核本来就知道、或几条子命令要共用一份的东西 */

import type { ProjectConfig } from './plugin.ts'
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
  /** 由 agent 运行（看 agent 工具设的环境变量，清单在 src/core/io.ts 的 AGENT_VARIABLES） */
  agent: boolean
  /**
   * `text` 可以带颜色：stdout 接着终端、不是 agent，也没有被 `NO_COLOR` 关掉（`FORCE_COLOR` 可以强制打开）。
   * 是 false 时 `text` 里不能有颜色码：这时读它的是管道那头的程序或者 agent
   */
  color: boolean
}

/** 接着的终端：stdin 和 stdout 都是终端时才有 */
export interface Terminal {
  input: NodeJS.ReadStream
  output: NodeJS.WriteStream
}

/**
 * 把终端交给子进程运行（stdio 继承），等它退出：返回它的退出码，被信号结束时是 128 + 信号编号。
 * 子进程运行期间 Ctrl+C 和 SIGTERM 归它处理：ruleo 不触发 `signal`、不计时退出，等它收尾完
 */
export type Foreground = (
  command: string,
  parameters: string[],
  options: { cwd: string },
) => Promise<number>

/**
 * 执行 `task` 期间，在终端里显示正在做 `message`（转圈）；做完、抛错都会清掉，返回 `task` 的结果。
 * 要等一会儿的步骤（联网、起子进程）都包上，不然看起来像卡住了。没有人在看时（管道、agent、CI）只执行 `task`。
 * 知道一共要做多少时，在 `task` 里调用收到的 `report(做完几个, 一共几个)`：说明后面多一个进度条。只报真的做完的。
 * `waiting`：还没轮到，在等别的先做完，不转圈。`task` 里不能提问（`terminal`）：画面会叠在一起
 */
export type Progress = <Value>(
  message: string,
  task: (report: (done: number, total: number) => void) => Promise<Value> | Value,
  options?: { waiting?: boolean },
) => Promise<Value>

/** 正在运行的这个 ruleo：要在别的时候再起一次自己（如写进别的工具的 hook 里）时用，不能假定 PATH 里找得到 */
export interface Self {
  /** Node 的绝对路径 */
  node: string
  /** ruleo 入口脚本的绝对路径：`node script <命令>` 就是再运行一次 */
  script: string
}

/**
 * 正在运行的这个 ruleo 的版本，和它是怎么装的。
 * `global` 的 `manager` 是按安装路径认出来的，用来给出更新命令；要真的运行 `pnpm add --global`，还要再问 pnpm
 */
export type InstalledRuleo = {
  /** 包名 */
  name: string
  version: string
} &
  /** 不在当前项目里。`manager` 是用哪个包管理器装的，认不出来是 undefined */
  (
    | { install: 'global'; manager: GlobalManager | undefined }
    /** npx、pnpm dlx、yarn dlx、bunx 临时运行的，没有装好的一份可以更新 */
    | { install: 'temporary' }
    /** `project` 是装它的项目（绝对路径） */
    | { install: 'project'; project: string }
    /** 在 ruleo 自己的仓库里直接运行源码 */
    | { install: 'source' }
  )

/** 全局安装 ruleo 用的包管理器 */
export type GlobalManager = 'pnpm' | 'npm' | 'yarn' | 'bun' | 'volta' | 'brew'

/** 一个版本的更新日志 */
export interface ReleaseNotes {
  version: string
  /** 第一行是版本号，后面是缩进过的内容，可以直接显示 */
  text: string
}

/** 模板仓库的一个版本 */
export interface TemplateVersion {
  commit: string
  /** 给人看的：提交上有 tag 时是 tag，否则是提交号的前 7 位 */
  name: string
}

/** 要查的模板仓库，和项目现在对应它的哪个提交 */
export interface TemplateQuery {
  /** git 地址，或本机的绝对路径 */
  source: string
  /** 分支或 tag，不写时是模板仓库默认的分支 */
  ref?: string | undefined
  from: string
}

export interface TemplateStatus {
  from: TemplateVersion
  /** 现在最新的；和 `from` 是同一个提交时没有更新 */
  to: TemplateVersion
  /** 两个版本之间改了什么的网页；没有更新、认不出是哪个平台时没有 */
  compareUrl?: string
}

/**
 * ruleo 自己和项目模板的更新。检查和提示由内核做，这里给想自己处理的命令用
 * （`ruleo self-update`、`ruleo upgrade-template --check`）
 */
export interface Updates {
  current: () => Promise<InstalledRuleo>
  /** 现在去查最新发布的版本，要联网；查不到时抛错 */
  latest: () => Promise<string>
  /**
   * 别的包管理器全局安装的：使用者要自己运行、用同一个包管理器更新到 `version` 的命令（给人看的一行）。
   * pnpm 装的（`pnpm add --global` 由 self-update 运行）、认不出来的、不是全局安装的是 undefined
   */
  updateCommand: (version: string) => Promise<string | undefined>
  /** 随包发布的更新日志里比 `since` 新的各个版本，新的在前；不写 `since` 时只有当前版本。没有日志时是空数组 */
  changelog: (since?: string) => Promise<ReleaseNotes[]>
  /** 记下使用者看过了从 `since` 到当前版本的日志，以后的命令不再显示。中间有没看过的版本时不记 */
  markSeen: (since: string) => Promise<void>
  /** 现在去查模板仓库最新的提交，要联网；查不到时抛错 */
  latestTemplate: (query: TemplateQuery) => Promise<TemplateStatus>
}

/** 怎么装的：`InstalledRuleo` 去掉包名和版本 */
export type InstallKind = InstalledRuleo extends infer Each
  ? Each extends unknown
    ? Omit<Each, 'name' | 'version'>
    : never
  : never

/** 整理 issue 用的环境信息，已经脱敏（家目录换成 `~`） */
export interface BugEnvironment {
  /** ruleo 的版本 */
  version: string
  /** Node 的版本，如 `v24.15.0` */
  node: string
  /** 系统、版本和架构，如 `darwin 24.6.0 arm64` */
  os: string
  /** 认不出来时没有 */
  install?: InstallKind
}

/**
 * 内核记下的一次报错：多半是 ruleo 自己的问题时（`internal`、内置插件运行时出的错）才记。
 * 每个字段都脱敏过（家目录换成 `~`、网址里的用户名和密码、格式明确的密钥），可以直接贴进 issue
 */
export interface BugRecord extends BugEnvironment {
  /** 按时间排序的标识 */
  id: string
  /** 出错的时间（ISO） */
  time: string
  /** 运行的命令，不含 node 和脚本路径 */
  argv: string[]
  code: string
  kind: string
  message: string
  /** 从报错开始沿着 cause 往下，每一层的堆栈；不加 `--debug` 也记全 */
  stack: string
  /** 出错的内置插件 */
  plugin?: string
  /** 出错的命令或子命令的全名（`info project`），旧的记录里没有 */
  command?: string
}

/** ruleo 自己的地址，来自包的 package.json；没配的是 undefined */
export interface RuleoLinks {
  /** 文档站的根地址（`homepage`），末尾没有 `/` */
  homepage: string | undefined
  /** 仓库地址（`bugs.url` 去掉 `/issues`），末尾没有 `/` */
  issues: string | undefined
}

/** 给 `ruleo bug` 整理 issue 用。都是调用时才读文件，不调用不花时间 */
export interface Bugs {
  /** 内核记下的报错（`~/.ruleo/bugs/`，最多 10 条），新的在前；没有时是空数组 */
  records: () => Promise<BugRecord[]>
  /** 现在的环境：没有记录、只整理环境信息时用 */
  environment: () => Promise<BugEnvironment>
  links: () => Promise<RuleoLinks>
}

/** 写到 stderr，不影响 stdout 里的结果 */
export interface Logger {
  info: (message: string) => void
  warn: (message: string) => void
  /** 只在 `--debug` 时输出 */
  debug: (message: string) => void
}

/** 按依赖认出来的框架 */
export type Framework = 'vue' | 'react'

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
  /**
   * 脚本说明：脚本名 → 说明，来自 `ruleo.config.ts` 的 `scriptInfo`（`packages` 里这个包的优先，其次 `common`），常见的脚本名有内置的说明。
   * 只有写了说明的脚本，键都在 `scripts` 里；说明里的换行和连续空白已经压成一个空格
   */
  scriptInfo: Record<string, string>
  /** 用 `workspace:` 依赖了哪些本地包（包名） */
  dependencies: string[]
  /**
   * 按依赖认出来的框架：`dependencies` / `peerDependencies` 里有 vue 或 react。
   * 不看 `devDependencies`：只在那里出现的多半是测试样例或文档站用的（如共享 lint 配置的包、VitePress 的文档站），
   * 包本身不是这个框架的应用或组件库。都没有、或两个都有时是 undefined：不猜
   */
  framework: Framework | undefined
}

/**
 * 这次改动影响到的范围。改动 = 当前分支从主分支分叉之后的全部改动：
 * 分支上的提交、未提交的改动、未跟踪的文件。
 */
export interface Affected {
  /** 和哪个提交比的：当前分支从主分支（origin/HEAD，其次 main、master）分叉的地方 */
  base: string
  /** 改动的文件，相对仓库根目录，用 `/` 分隔；删除的文件也在里面 */
  files: string[]
  /** 影响到的包：改动的文件所在的包，加上依赖它们的包；顺序同 `packages()` */
  packages: WorkspacePackage[]
  /** 改了不属于任何子包的文件（`*.md` 除外）：说不清影响谁，所有包都算受影响 */
  all: boolean
}

/** 仓库里的包。第一次调用才读，一次运行只读一次，几条子命令共用 */
export interface Workspace {
  /** 所有包，根目录排第一个，其余按目录排序；不是 monorepo 时只有根目录 */
  packages: () => Promise<WorkspacePackage[]>
  /** 文件属于哪个包；相对路径按仓库根目录算，不在仓库里时是 undefined */
  packageOf: (file: string) => Promise<WorkspacePackage | undefined>
  /** 这次改动影响到哪些包（要在 git 仓库里）：只查改动的部分时用，几条子命令算出来的范围一致 */
  affected: () => Promise<Affected>
  /**
   * `ruleo.config.ts` 的 `scriptInfo` 里对不上的地方（写了没有的包、包里没有的脚本），每条第一句是改法。
   * 对不上的说明不生效，但不让 `packages()` 失败：别的命令照常运行，由用到说明的命令（`ruleo run`）提示
   */
  scriptInfoProblems: () => Promise<string[]>
}

/**
 * 上下文的形状，`args` 的类型直接给出。插件一侧用下面的 `Context<声明, 选项>`；
 * 分成两层是为了让类型检查比较的是推出来的 `args`，而不是声明本身。
 */
export interface ContextOf<Values, Options> {
  /** 声明过的参数；`multiple` 的命令里，几条子命令拿到的都是命令上共用的那份 */
  args: Values
  /** `ruleo.config.ts` 里传给这个插件的选项 */
  options: Options
  /** 在哪个目录运行的 */
  cwd: string
  /** 仓库根目录：`ruleo.config.ts` 所在的目录 */
  root: string
  /**
   * `ruleo.config.ts` 里 `plugins` 以外的设置（如 `generate`），内核已经加载并校验过，形状和类型一致；
   * 没有配置文件时是 `{}`。只读：整次运行共用一份
   */
  config: Readonly<ProjectConfig>
  /**
   * 环境变量。起子进程要改其中几个时用：`env: { ...env, GIT_TERMINAL_PROMPT: '0' }`，不要直接读 `process.env`
   * （测试里给的环境变量才管用）。颜色、agent、CI 已经判断好了，看 `mode`
   */
  env: Readonly<Record<string, string | undefined>>
  self: Self
  mode: Mode
  log: Logger
  progress: Progress
  /** Ctrl+C 或进程被终止时触发：传给子进程和请求，让它们一起停 */
  signal: AbortSignal
  workspace: Workspace
  updates: Updates
  /** 内核记下的报错和 ruleo 自己的地址，`ruleo bug` 用 */
  bugs: Bugs
  /**
   * 可以提问的终端：只在 `mode.interactive` 时有，否则是 undefined。
   * 用完要还原（关掉 raw mode、移除监听、pause），之后才能 `foreground`
   */
  terminal: Terminal | undefined
  /** 命令要按子进程的退出码退出时，把返回值放进 Result 的 `exitCode` */
  foreground: Foreground
}

/** `run` 拿到的上下文：`Context<typeof deployArguments, DeployOptions>` */
export type Context<Arguments extends ArgumentsSpec = ArgumentsSpec, Options = unknown> = ContextOf<
  InferArguments<Arguments>,
  Options
>
