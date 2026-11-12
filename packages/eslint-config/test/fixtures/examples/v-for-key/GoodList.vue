<script setup lang="ts">
defineProps<{
  /** 要展示的用户 */
  users: { id: number; name: string }[]
}>()
</script>

<template>
  <ul>
    <li v-for="user in users" :key="user.id">{{ user.name }}</li>
  </ul>
</template>
