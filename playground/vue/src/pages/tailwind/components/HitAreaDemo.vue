<script setup lang="ts">
import { ref } from 'vue'

const count = ref(0)
</script>

<template>
  <section class="playground-card">
    <p class="text-sm text-gray-500">
      热区（红色虚线是 debug-hit 画出的可点击范围，点虚线里面也能计数）：
    </p>
    <div class="flex items-center gap-8 py-4">
      <button
        class="hit-4 size-6 rounded-full bg-blue-500 debug-hit"
        type="button"
        @click="count++"
      />
      <button
        class="hit-x-6 hit-y-2 size-6 rounded-full bg-green-500 debug-hit"
        type="button"
        @click="count++"
      />
      <span class="text-sm">点击次数：{{ count }}</span>
    </div>
  </section>
</template>

<style scoped>
/* 组件自己定义的类：ESLint 只检查热区 hit-* 和多语言图片 bg-i18n-*，这里不会被误报 */
.playground-card {
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
}
</style>
