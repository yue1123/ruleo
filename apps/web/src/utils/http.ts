export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/** 统一请求封装：所有 api/ 下的函数都通过它发请求 */
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    throw new HttpError(res.status, `请求失败：${res.status} ${url}`)
  }
  return (await res.json()) as T
}
