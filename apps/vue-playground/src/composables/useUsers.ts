import type { Ref } from 'vue'

import { debounce } from 'es-toolkit'
import { ref, watch, onScopeDispose } from 'vue'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/vue-query'

import { getUser, createUser, searchUsers } from '@/api/user'

/** 按名字搜索用户：输入停止 300ms 后才请求（es-toolkit 的 debounce），结果按关键字缓存 */
export function useUserSearch() {
  const keyword = ref('')
  const debouncedKeyword = ref('')
  const update = debounce((value: string) => {
    debouncedKeyword.value = value
  }, 300)
  watch(keyword, (value) => {
    update(value)
  })
  onScopeDispose(() => {
    update.cancel()
  })

  const { data, error, isPending, isFetching } = useQuery({
    queryKey: ['users', debouncedKeyword],
    queryFn: () => searchUsers(debouncedKeyword.value),
    // 换关键字时先显示上一次的结果，不闪回「加载中」
    placeholderData: keepPreviousData,
  })
  return { keyword, users: data, error, isPending, isFetching }
}

/** 单个用户：id 变化（如从 /users/1 跳到 /users/2）时按新的 id 请求 */
export function useUser(id: Readonly<Ref<number>>) {
  const { data, error, isPending } = useQuery({
    queryKey: ['user', id],
    queryFn: () => getUser(id.value),
  })
  return { user: data, error, isPending }
}

/** 新增用户：成功后让所有用户列表的缓存失效，重新请求 */
export function useCreateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => createUser(name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
}
