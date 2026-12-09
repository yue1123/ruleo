import type { Ref } from 'vue'

import { watch, onMounted } from 'vue'

/**
 * 把 value 和地址栏的 `?key=` 同步，链接可以分享、返回时能恢复：挂载后从地址栏读（服务端渲染时没有 location），
 * 之后 value 变化时写回，等于 defaultValue 时去掉这个参数。
 * replaceState 传回 history.state：VitePress 的路由在里面记着滚动位置等状态
 */
export function useQueryParameter(key: string, value: Ref<string>, defaultValue: string): void
/** isValid：地址栏里的值不合法时不采用 */
export function useQueryParameter<T extends string>(
  key: string,
  value: Ref<T>,
  defaultValue: T,
  isValid: (raw: string) => raw is T,
): void
export function useQueryParameter(
  key: string,
  value: Ref<string>,
  defaultValue: string,
  isValid: (raw: string) => boolean = () => true,
): void {
  onMounted(() => {
    const raw = new URLSearchParams(location.search).get(key)
    if (raw !== null && isValid(raw)) value.value = raw
  })

  watch(value, (current) => {
    const url = new URL(location.href)
    if (current === defaultValue) url.searchParams.delete(key)
    else url.searchParams.set(key, current)
    history.replaceState(history.state, '', url)
  })
}
