/**
 * 内核的报错。每种报错一个稳定的 code：`--json` 里带上，测试按它断言，不依赖报错文字。
 * kind 说明该谁来修：usage 改命令行，config 改项目的配置文件，plugin 修插件，internal 是 CLI 自己的问题。
 */

const ERROR_KINDS = {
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

/** 第一行是一句完整的修改方法；CLI 只打印 message，`--debug` 时才带原因和堆栈；退出码 2 */
export class CliError extends Error {
  override name = 'CliError'

  /** 内核的报错是 ErrorCode；插件的 UsageError 可以带自己的 code */
  readonly code: string

  readonly kind: ErrorKind

  constructor(code: string, kind: ErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.code = code
    this.kind = kind
  }
}

/** 内核报错都经过这里：kind 由 code 决定 */
export function cliError(
  code: ErrorCode,
  message: string,
  options?: { cause?: unknown },
): CliError {
  return new CliError(code, ERROR_KINDS[code], message, options)
}

/** 拼进报错的原因：异常只取 message，其他值转成字符串 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
