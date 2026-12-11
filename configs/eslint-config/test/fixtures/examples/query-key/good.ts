import type { Ref } from 'vue'

import { useQuery } from '@tanstack/vue-query'

import { fetchUser } from './user'

export function useUser(id: Ref<number>) {
  return useQuery({
    queryKey: ['user', id],
    queryFn: () => fetchUser(id.value),
  })
}
