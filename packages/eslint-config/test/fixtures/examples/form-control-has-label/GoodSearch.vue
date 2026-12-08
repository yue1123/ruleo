<script setup lang="ts">
const keyword = defineModel<string>({ required: true })
</script>

<template>
  <label>
    搜索用户
    <input v-model="keyword" type="search" />
  </label>
  <!-- 界面上不显示文字时用 aria-label -->
  <input v-model="keyword" type="search" aria-label="搜索用户" />
</template>
