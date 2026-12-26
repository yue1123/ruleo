<script setup lang="ts">
import { useUserSearch } from '@/composables/useUsers'

import UserList from './components/UserList/index.vue'
import CreateUserForm from './components/CreateUserForm/index.vue'

const { keyword, users, error, isPending, isFetching } = useUserSearch()
</script>

<template>
  <main class="flex flex-col gap-3">
    <h1 class="text-xl font-semibold">用户</h1>
    <p class="text-sm text-gray-500">
      TanStack Query + MSW + es-toolkit：接口由 src/mocks/handlers.ts 模拟（.env.development 的
      VITE_ENABLE_MOCK），搜索框用 es-toolkit 的 debounce，右下角的按钮打开 Query 开发工具看缓存。
      点名字进入详情页 /users/:id。
    </p>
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
    <CreateUserForm />
  </main>
</template>
