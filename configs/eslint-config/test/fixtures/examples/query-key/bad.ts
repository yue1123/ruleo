import type { Ref } from 'vue'

import { useQuery } from '@tanstack/vue-query'

import { fetchUser } from './user'

export function useUser(id: Ref<number>) {
  // expect: @tanstack/query/exhaustive-deps
  return useQuery({
    queryKey: ['user'],
    queryFn: () => fetchUser(id.value),
  })
}
