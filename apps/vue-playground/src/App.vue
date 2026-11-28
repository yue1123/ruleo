<script setup lang="ts">
import { ref } from 'vue'
import { VueQueryDevtools } from '@tanstack/vue-query-devtools'

import { i18nImage } from '@/i18n-images'
import FrameView from '@/views/FrameView.vue'
import UsersView from '@/views/UsersView.vue'

const count = ref(0)

// 多语言图片：当前语言以 <html lang> 为准，切换时同步改它；真实项目里这里是 i18n 库的 locale
const lang = ref(document.documentElement.lang)
function switchLang(next: string): void {
  lang.value = next
  document.documentElement.lang = next
}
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

    <section class="playground-card flex flex-col gap-3">
      <p class="text-sm text-gray-500">
        多语言图片（src/assets/i18n/）：背景图按 &lt;html lang&gt; 切换；缺图的语言（en、zh-TW、ko
        没有 badge，de 整个没有）回退到 zh：
      </p>
      <div class="flex gap-2">
        <button
          v-for="item in ['zh-CN', 'zh-TW', 'en-US', 'ja', 'ko', 'fr-FR', 'de']"
          :key="item"
          class="rounded-sm border px-2 py-1 text-sm"
          :class="{ 'bg-gray-200': lang === item }"
          type="button"
          @click="switchLang(item)"
        >
          {{ item }}
        </button>
      </div>
      <div class="h-20 w-80 bg-i18n-banner bg-contain bg-no-repeat" data-testid="banner-bg" />
      <img alt="banner" class="h-20 w-80" :src="i18nImage('banner', lang)" />
      <div class="h-20 w-80 bg-i18n-badge bg-contain bg-no-repeat" data-testid="badge-bg" />
    </section>

    <section class="playground-card flex flex-col gap-3">
      <p class="text-sm text-gray-500">
        TanStack Query + MSW + es-toolkit：接口由 src/mocks/handlers.ts 模拟（.env.development 的
        VITE_ENABLE_MOCK），搜索框用 es-toolkit 的 debounce，右下角的按钮打开 Query 开发工具看缓存：
      </p>
      <UsersView />
    </section>

    <section class="playground-card flex flex-col gap-3">
      <p class="text-sm text-gray-500">
        @ruleo/frame：在灰色区域里移动指针，点每帧先读区域位置、再算缓动、最后写
        transform；点「让一个回调抛错」后控制台有报错，点照样跟着走：
      </p>
      <FrameView />
    </section>
  </main>
  <VueQueryDevtools />
</template>

<style scoped>
/* 组件自己定义的类：ESLint 只检查热区 hit-* 和多语言图片 bg-i18n-*，这里不会被误报 */
.playground-card {
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
}
</style>
