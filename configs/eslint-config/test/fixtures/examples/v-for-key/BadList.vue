<script setup lang="ts">
defineProps<{
  /** 要展示的用户 */
  users: { id: number; name: string }[]
}>()
</script>

<template>
  <ul>
    <!-- expect: vue/require-v-for-key -->
    <li v-for="user in users">{{ user.name }}</li>
  </ul>
</template>
