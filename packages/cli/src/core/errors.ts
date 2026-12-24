/**
 * 内核的报错。每种报错一个稳定的 code：`--json` 里带上，测试按它断言，不依赖报错文字。
 * kind 说明该谁来修：usage 改命令行，config 改项目的配置文件，plugin 修插件，internal 是 CLI 自己的问题。
 */

import type { RuleoLinks } from '../api/context.ts'

import { ruleoCommand } from '../api/ruleo-command.ts'

/** 新增一个 code 要有按它断言的用例：test/cli.test.ts 的报错表会对着这张表查 */
export const ERROR_KINDS = {
  /** 当前目录已经被删除 */
  CWD_NOT_FOUND: 'usage',
  OPTION_BEFORE_COMMAND: 'usage',
  UNKNOWN_COMMAND: 'usage',
  /** 命令带子命令，写的子命令名不对 */
  UNKNOWN_SUBCOMMAND: 'usage',
  /** 每次只执行一条的子命令：参数写在了子命令名前面 */
  OPTION_BEFORE_SUBCOMMAND: 'usage',
  PASSTHROUGH_GLOBAL_FLAG: 'usage',
  /** 命令带子命令、没有默认的子命令，却没写子命令名 */
  MISSING_SUBCOMMAND: 'usage',
  UNKNOWN_OPTION: 'usage',
  MISSING_VALUE: 'usage',
  UNEXPECTED_VALUE: 'usage',
  INVALID_NUMBER: 'usage',
  INVALID_CHOICE: 'usage',
  MISSING_OPTION: 'usage',
  MISSING_ARGUMENT: 'usage',
  UNEXPECTED_ARGUMENT: 'usage',
  /** 插件抛出的 UsageError 没写 code 时用它 */
  PLUGIN_USAGE: 'usage',
  /** 要算这次改动了什么，但不在 git 仓库里（或还没有提交、没装 git） */
  AFFECTED_NOT_GIT: 'usage',
  /** 找不到主分支，或当前分支和它没有共同的提交 */
  AFFECTED_NO_BASE: 'usage',

  /** 问不到 ruleo 最新发布的版本 */
  UPDATE_QUERY_FAILED: 'usage',

  CONFIG_LOAD_FAILED: 'config',
  CONFIG_INVALID: 'config',
  PLUGIN_DUPLICATE: 'config',
  WORKSPACE_INVALID: 'config',

  PLUGIN_API_VERSION: 'plugin',
  PLUGIN_INVALID: 'plugin',
  COMMAND_CONFLICT: 'plugin',
  SUBCOMMAND_CONFLICT: 'plugin',
  /** 往别的命令里加子命令，那个命令不存在，或者不收 */
  SUBCOMMAND_TARGET_INVALID: 'plugin',
  PLUGIN_LOAD_FAILED: 'plugin',
  PLUGIN_INVALID_MODULE: 'plugin',
  PLUGIN_INVALID_RESULT: 'plugin',
  PLUGIN_CRASHED: 'plugin',
  /** run 返回的 Promise 一直没结束，进程却没有事情可做了 */
  PLUGIN_UNFINISHED: 'plugin',

  INTERNAL: 'internal',
  /** 没被任何 try 接住的异常或 Promise rejection */
  UNCAUGHT: 'internal',
} as const

export type ErrorCode = keyof typeof ERROR_KINDS
export type ErrorKind = (typeof ERROR_KINDS)[ErrorCode]

const REFERENCE = '/cli/reference'

/**
 * 内核报错默认链到的文档（站内路径，由输出时接上文档站的地址）。
 * 插件运行时出的错（PLUGIN_CRASHED 等）和 internal 不链：文档帮不上，要的是去提 issue（见 reportTarget）
 */
const ERROR_DOCS: Partial<Record<ErrorCode, string>> = {
  OPTION_BEFORE_COMMAND: `${REFERENCE}#conventions`,
  UNKNOWN_COMMAND: REFERENCE,
  UNKNOWN_SUBCOMMAND: `${REFERENCE}#conventions`,
  OPTION_BEFORE_SUBCOMMAND: `${REFERENCE}#conventions`,
  PASSTHROUGH_GLOBAL_FLAG: `${REFERENCE}#conventions`,
  MISSING_SUBCOMMAND: `${REFERENCE}#conventions`,
  UNKNOWN_OPTION: `${REFERENCE}#conventions`,
  MISSING_VALUE: `${REFERENCE}#conventions`,
  UNEXPECTED_VALUE: `${REFERENCE}#conventions`,
  INVALID_NUMBER: `${REFERENCE}#conventions`,
  INVALID_CHOICE: `${REFERENCE}#conventions`,
  MISSING_OPTION: `${REFERENCE}#conventions`,
  MISSING_ARGUMENT: `${REFERENCE}#conventions`,
  UNEXPECTED_ARGUMENT: `${REFERENCE}#conventions`,
  AFFECTED_NOT_GIT: `${REFERENCE}#changed`,
  AFFECTED_NO_BASE: `${REFERENCE}#changed`,
  UPDATE_QUERY_FAILED: `${REFERENCE}#self-update`,
  CONFIG_LOAD_FAILED: '/cli/plugin-api#config',
  CONFIG_INVALID: '/cli/plugin-api#config',
  PLUGIN_DUPLICATE: '/cli/plugin-api#config',
  WORKSPACE_INVALID: `${REFERENCE}#errors`,
  PLUGIN_API_VERSION: `${REFERENCE}#errors`,
  PLUGIN_INVALID: '/cli/plugin-api#define-plugin',
  COMMAND_CONFLICT: `${REFERENCE}#errors`,
  SUBCOMMAND_CONFLICT: `${REFERENCE}#errors`,
  SUBCOMMAND_TARGET_INVALID: '/cli/plugin-api#subcommands',
}

/** 出错的是哪个插件：内置的问题归 ruleo，外部的归插件的维护者 */
export interface ErrorSource {
  plugin: string
  isBuiltin: boolean
  /** 出错的命令或子命令的全名，如 `info project` */
  command?: string
}

export interface CliErrorOptions {
  cause?: unknown
  /** 讲这个错怎么改的文档：完整的 http(s) 地址，或 `/` 开头的站内路径（接在 ruleo 的文档站后面） */
  docs?: string | undefined
  /** 插件运行时出的错，记下是哪个插件；内核自己的错没有 */
  source?: ErrorSource | undefined
}

/** 第一行是一句完整的修改方法；CLI 只打印 message，`--debug` 时才带原因和堆栈；退出码 2 */
export class CliError extends Error {
  override name = 'CliError'

  /** 内核的报错是 ErrorCode；插件的 UsageError 可以带自己的 code */
  readonly code: string

  readonly kind: ErrorKind

  readonly docs: string | undefined

  readonly source: ErrorSource | undefined

  constructor(code: string, kind: ErrorKind, message: string, options: CliErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.code = code
    this.kind = kind
    this.docs = options.docs
    this.source = options.source
  }
}

/** 内核报错都经过这里：kind 由 code 决定，没写 docs 时用这个 code 默认的 */
export function cliError(
  code: ErrorCode,
  message: string,
  options: CliErrorOptions = {},
): CliError {
  return new CliError(code, ERROR_KINDS[code], message, {
    ...options,
    docs: options.docs ?? ERROR_DOCS[code],
  })
}

/** 没配地址：ruleo 自己的地址来自包自己的 package.json（core/updates/package.ts） */
export const NO_LINKS: RuleoLinks = { homepage: undefined, issues: undefined }

export function isWebAddress(text: string): boolean {
  return /^https?:\/\/\S+$/iu.test(text)
}

/**
 * 报错链到的文档的完整地址：完整的 http(s) 地址原样用；`/` 开头的站内路径接在 ruleo 的文档站后面
 * （外部插件写的站内路径在 run/invoke.ts 转换报错时就去掉了）。没配文档站时没有链接
 */
export function documentationUrl(
  error: CliError | undefined,
  links: RuleoLinks,
): string | undefined {
  const written = error?.docs
  if (written === undefined || isWebAddress(written)) return written
  return written.startsWith('/') && links.homepage !== undefined
    ? `${links.homepage}${written}`
    : undefined
}

/** 出这个错该找谁：`ruleo` 是 ruleo 自己的问题（提示 `ruleo bug`），`plugin` 是外部插件的 */
export type ReportTarget = { to: 'ruleo' } | { to: 'plugin'; plugin: string }

/** 提示里给的命令 */
export function bugCommand(): string {
  return `${ruleoCommand()} bug`
}

/**
 * 只在多半是 ruleo 自己的问题时提示去提 issue：`internal`、内置插件运行时出的错，以及 CliError 以外的异常。
 * 外部插件出的错（包括它运行时没接住的异常）归插件的维护者；`usage`、`config` 归使用者自己改，都不提示。
 * 注册插件时报的 plugin 类错（声明写错、重名）不知道是谁的运行时问题，也不提示：报错里已经写了是哪个插件
 */
export function reportTarget(error: unknown): ReportTarget | undefined {
  if (!(error instanceof CliError)) return { to: 'ruleo' }
  if (error.kind === 'usage' || error.kind === 'config') return undefined
  const { source } = error
  if (source !== undefined) {
    return source.isBuiltin ? { to: 'ruleo' } : { to: 'plugin', plugin: source.plugin }
  }
  return error.kind === 'internal' ? { to: 'ruleo' } : undefined
}

/** 拼进报错的原因：异常只取 message，其他值转成字符串 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
