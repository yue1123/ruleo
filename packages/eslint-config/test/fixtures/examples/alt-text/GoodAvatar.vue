<script setup lang="ts">
defineProps<{
  /** 头像地址 */
  src: string
  /** 用户名，读屏软件读出的替代文本 */
  name: string
}>()
</script>

<template>
  <img :src="src" :alt="name" />
  <!-- 纯装饰的图片写空的 alt，读屏软件会跳过它 -->
  <img src="/divider.svg" alt="" />
</template>
