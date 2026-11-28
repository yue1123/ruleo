<script setup lang="ts">
import { ref } from 'vue'

import UserList from '@/components/UserList.vue'
import { useCreateUser, useUserSearch } from '@/composables/useUsers'

const { keyword, users, error, isPending, isFetching } = useUserSearch()
const { mutate: create, isPending: isCreating } = useCreateUser()

const newName = ref('')
function submit(): void {
  const name = newName.value.trim()
  if (!name) return
  create(name, {
    onSuccess: () => {
      newName.value = ''
    },
  })
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-center gap-2 text-sm">
      搜索
      <input
        v-model="keyword"
        class="flex-1 rounded-sm border px-2 py-1"
        placeholder="停止输入 300ms 后才请求"
      />
      <span v-if="isFetching" class="text-xs text-gray-500">请求中…</span>
    </label>
    <p v-if="isPending" class="text-sm text-gray-500">加载中…</p>
    <p v-else-if="error" class="text-sm text-red-600" role="alert">{{ error.message }}</p>
    <UserList v-else-if="users" :users="users" />
    <form class="flex gap-2 text-sm" @submit.prevent="submit">
      <input
        v-model="newName"
        class="flex-1 rounded-sm border px-2 py-1"
        placeholder="新用户的名字"
      />
      <button class="rounded-sm border px-2 py-1" :disabled="isCreating" type="submit">添加</button>
    </form>
  </div>
</template>
