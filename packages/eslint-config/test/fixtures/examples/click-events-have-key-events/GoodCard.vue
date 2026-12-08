<script setup lang="ts">
const emits = defineEmits<{ open: [] }>()
</script>

<template>
  <!-- <button> 本身能用 Tab 聚焦、用回车和空格触发，读屏软件也会读出「按钮」 -->
  <button type="button" class="card" @click="emits('open')">查看详情</button>
</template>
