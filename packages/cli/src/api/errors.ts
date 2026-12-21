/** 插件报给使用者的错。内核用 Symbol.for 认它：插件和内核各自打包时拿到的不是同一个类，instanceof 认不出 */

const USAGE_ERROR = Symbol.for('@ruleo/cli:UsageError')

export interface UsageErrorOptions {
  cause?: unknown
  /** 出现在 `--json` 的报错里，不写时是 `PLUGIN_USAGE` */
  code?: string
  /**
   * 讲这个错怎么改的文档，完整的 http(s) 地址：内核把它放在报错的最后一行、`--json` 的 `error.docs` 里。
   * 内置插件可以写 `/` 开头的站内路径，由内核接在 ruleo 的文档站后面；外部插件写站内路径不会输出
   */
  docs?: string
}

/**
 * 使用者自己能修的错（参数给得不对、缺了某个文件）：内核原样输出 message，不当成插件出错。
 * 第一行写改法。
 */
export class UsageError extends Error {
  override name = 'UsageError'

  readonly code: string | undefined

  readonly docs: string | undefined

  readonly [USAGE_ERROR] = true

  constructor(message: string, options: UsageErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.code = options.code
    this.docs = options.docs
  }
}

export function isUsageError(error: unknown): error is UsageError {
  // 不用 instanceof UsageError：见文件开头
  return error instanceof Error && (error as Partial<UsageError>)[USAGE_ERROR] === true
}
