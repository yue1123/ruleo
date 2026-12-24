<script setup lang="ts">
defineProps<{
  /** 在路线上是第几站 */
  value: number
}>()
</script>

<template>
  <span class="station">
    <span class="visually-hidden">第</span>{{ value }}<span class="visually-hidden">站</span>
  </span>
</template>

<style scoped>
.station {
  z-index: 1;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--map-accent);
  font-size: 12px;
  font-weight: 650;
  line-height: 20px;
  text-align: center;
  color: var(--vp-c-bg);
}
</style>
