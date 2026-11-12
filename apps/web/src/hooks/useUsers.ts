import { useQuery } from '@tanstack/react-query'

import { fetchUsers } from '@/api/user'

export const userKeys = {
  all: ['users'] as const,
}

/** 服务端数据统一用 TanStack Query 封装成 hook，组件不直接调用 api */
export function useUsers() {
  return useQuery({ queryKey: userKeys.all, queryFn: fetchUsers })
}
