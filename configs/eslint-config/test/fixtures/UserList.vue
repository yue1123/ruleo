<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  /** 用户名列表 */
  users: string[]
}>()
const keyword = ref('')

// expect: @typescript-eslint/no-explicit-any
function isMatch(name: any): boolean {
  // expect: eqeqeq, unicorn/prefer-includes
  return name.indexOf(keyword.value) != -1 || props.users.length === 0
}
</script>

<template>
  <ul>
    <!-- expect: vue/require-v-for-key -->
    <li v-for="user in props.users">{{ isMatch(user) ? user : '' }}</li>
  </ul>
  <!-- expect: vue/no-unused-refs -->
  <input ref="unusedInput" v-model="keyword" aria-label="关键词" />
</template>
