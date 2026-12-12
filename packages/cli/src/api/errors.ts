/** 插件报给使用者的错。内核用 Symbol.for 认它：插件和内核各自打包时拿到的不是同一个类，instanceof 认不出 */

const USAGE_ERROR = Symbol.for('@ruleo/cli:UsageError')

/**
 * 使用者自己能修的错（参数给得不对、缺了某个文件）：内核原样输出 message，不当成插件出错。
 * 第一行写改法。`code` 会出现在 `--json` 的报错里，不写时是 `PLUGIN_USAGE`。
 */
export class UsageError extends Error {
  override name = 'UsageError'

  readonly code: string | undefined

  readonly [USAGE_ERROR] = true

  constructor(message: string, options: { cause?: unknown; code?: string } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.code = options.code
  }
}

export function isUsageError(error: unknown): error is UsageError {
  // 不用 instanceof UsageError：见文件开头
  return error instanceof Error && (error as Partial<UsageError>)[USAGE_ERROR] === true
}
