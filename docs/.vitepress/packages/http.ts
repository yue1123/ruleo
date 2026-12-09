/**
 * 访问 registry 的 HTTP 请求：限制并发、超时、对网络错误和 5xx 重试。
 * 失败时抛出的错误第一行说明是哪一步、哪个地址、可能的原因。
 */

const MAX_CONCURRENCY = 6
const TIMEOUT_MS = 30_000
const RETRIES = 2

/** 并发限制：超过上限的请求排队，前一个结束时把名额直接转交给队首（不经过计数，避免被插队） */
function createLimiter(max: number): { acquire: () => Promise<void>; release: () => void } {
  const state = { active: 0 }
  const waiting: (() => void)[] = []
  return {
    acquire: async () => {
      if (state.active < max) {
        state.active++
        return
      }
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
      })
    },
    release: () => {
      const next = waiting.shift()
      if (next) next()
      else state.active--
    },
  }
}

const limiter = createLimiter(MAX_CONCURRENCY)

const STATUS_HINTS: Record<number, string> = {
  401: 'token 无效或已过期，检查 GITLAB_PACKAGES_TOKEN',
  403: 'token 权限不足，至少需要 read_api',
  404: '地址不存在或没有权限，检查 GITLAB_API_URL、GITLAB_PACKAGES_GROUP',
}

export class RegistryRequestError extends Error {
  readonly status: number | undefined

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'RegistryRequestError'
    this.status = status
  }
}

export interface RequestOptions<T> {
  /** 这一步在做什么，用在报错里，如「列出 group 的包」 */
  what: string
  headers: Record<string, string>
  read: (response: Response) => Promise<T>
}

export interface RequestResult<T> {
  value: T
  headers: Headers
}

/** 发一个 GET 请求并读出响应体；4xx 直接报错，网络错误和 5xx 重试 */
export async function request<T>(
  url: string,
  options: RequestOptions<T>,
): Promise<RequestResult<T>> {
  let lastError: unknown
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    await limiter.acquire()
    try {
      const response = await fetch(url, {
        headers: options.headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) {
        return { value: await options.read(response), headers: response.headers }
      }
      // 不读的响应体也要释放，连接才能给后面的请求复用
      await response.body?.cancel()
      const hint = STATUS_HINTS[response.status]
      const error = new RegistryRequestError(
        `${options.what}失败：HTTP ${response.status}（${url}）${hint ? `，${hint}` : ''}`,
        response.status,
      )
      if (response.status < 500) throw error
      lastError = error
    } catch (error) {
      if (error instanceof RegistryRequestError && (error.status ?? 500) < 500) throw error
      lastError = error
    } finally {
      limiter.release()
    }
  }
  if (lastError instanceof RegistryRequestError) throw lastError
  throw new RegistryRequestError(`${options.what}失败：${String(lastError)}（${url}）`)
}
