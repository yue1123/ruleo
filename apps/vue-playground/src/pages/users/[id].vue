<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import { useUser } from '@/composables/useUsers'

import AdminBadge from './components/AdminBadge.vue'

// 路由名 '/users/[id]' 由文件路径生成，route.params.id 因此有类型
const route = useRoute('/users/[id]')
const id = computed(() => Number(route.params.id))
const { user, error, isPending } = useUser(id)
</script>

<template>
  <main class="flex flex-col gap-3 text-sm">
    <RouterLink class="text-blue-600" to="/users">← 返回用户列表</RouterLink>
    <p v-if="isPending" class="text-gray-500">加载中…</p>
    <p v-else-if="error" class="text-red-600" role="alert">{{ error.message }}</p>
    <template v-else-if="user">
      <h1 class="flex items-center gap-2 text-xl font-semibold">
        {{ user.name }}
        <AdminBadge v-if="user.isAdmin" />
      </h1>
      <p class="text-gray-500">用户编号：{{ user.id }}</p>
    </template>
  </main>
</template>
