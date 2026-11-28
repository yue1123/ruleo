/**
 * 发请求的唯一入口：路径按当前页面的地址补全（测试环境的 fetch 不认相对路径），失败时抛出带状态码的错误
 */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(new URL(path, location.origin), init)
  if (!response.ok) throw new Error(`请求 ${path} 失败：${response.status}`)
  return (await response.json()) as T
}
