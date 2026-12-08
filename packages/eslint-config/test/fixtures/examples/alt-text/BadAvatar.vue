<script setup lang="ts">
defineProps<{
  /** 头像地址 */
  src: string
}>()
</script>

<template>
  <!-- expect: vuejs-accessibility/alt-text -->
  <img :src="src" />
</template>
