<script setup lang="ts">
const color = 'red'
</script>

<template>
  <div class="box" />
</template>

<!-- Vue 的 :deep()、:global()、v-bind() 都放行 -->
<style scoped>
.box :deep(.inner) {
  color: v-bind(color);
}

:global(.dark) .box {
  /* expect: property-no-unknown */
  colr: red;
}
</style>

<style scoped lang="scss">
$size: 4px;

.box {
  padding: $size;

  &:hover {
    /* expect: ruleo/media-prefers-reduced-motion */
    transition: opacity 0.2s;
  }
}
</style>
