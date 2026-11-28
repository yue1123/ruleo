<script setup lang="ts">
import type { User } from '@/types/user'

defineProps<{
  /** 要显示的用户，空数组时显示「没有匹配的用户」 */
  users: User[]
}>()
</script>

<template>
  <ul class="flex flex-col gap-1 text-sm">
    <li v-for="user in users" :key="user.id" class="flex items-center gap-2">
      {{ user.name }}
      <span v-if="user.isAdmin" class="rounded-sm bg-blue-100 px-1 text-xs text-blue-700">
        管理员
      </span>
    </li>
    <li v-if="users.length === 0" class="text-gray-500">没有匹配的用户</li>
  </ul>
</template>
