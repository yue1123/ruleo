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
  <input v-model="keyword" aria-label="搜索用户" />
  <!-- type 和标签可能在对象里，从模板上看不出来，不检查 -->
  <input v-model="keyword" v-bind="$attrs" />
</template>
