<script setup lang="ts">
import type { User } from '@/types/user'

import AdminBadge from '../AdminBadge/index.vue'

defineProps<{
  /** 要显示的用户，空数组时显示「没有匹配的用户」 */
  users: User[]
}>()
</script>

<template>
  <ul class="flex flex-col gap-1 text-sm">
    <li v-for="user in users" :key="user.id" class="flex items-center gap-2">
      <RouterLink class="text-blue-600" :to="{ name: 'UsersId', params: { id: user.id } }">
        {{ user.name }}
      </RouterLink>
      <AdminBadge v-if="user.isAdmin" />
    </li>
    <li v-if="users.length === 0" class="text-gray-500">没有匹配的用户</li>
  </ul>
</template>
