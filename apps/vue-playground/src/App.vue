<script setup lang="ts">
import { ref } from 'vue'

const count = ref(0)
</script>

<template>
  <main class="mx-auto flex max-w-md flex-col gap-6 p-6">
    <h1 class="text-xl font-semibold">Tailwind 工具类调试</h1>

    <section class="playground-card">
      <p class="text-sm text-gray-500">
        热区（红色虚线是 debug-hit 画出的可点击范围，点虚线里面也能计数）：
      </p>
      <div class="flex items-center gap-8 py-4">
        <button
          class="hit-4 debug-hit size-6 rounded-full bg-blue-500"
          type="button"
          @click="count++"
        />
        <button
          class="size-1 hit-x-6 hit-y-2 debug-hit size-6 rounded-full bg-green-500"
          type="button"
          @click="count++"
        />
        <span class="text-sm">点击次数：{{ count }}</span>
      </div>
    </section>
  </main>
</template>

<style scoped>
/* 组件自己定义的类：ESLint 只检查热区类名 hit-*，这里不会被误报 */
.playground-card {
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
}
</style>
