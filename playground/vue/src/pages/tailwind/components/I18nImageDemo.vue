<script setup lang="ts">
import { ref } from 'vue'

import { i18nImage } from '@/i18n-images'

// 多语言图片：当前语言以 <html lang> 为准，切换时同步改它；真实项目里这里是 i18n 库的 locale
const lang = ref(document.documentElement.lang)
function switchLang(next: string): void {
  lang.value = next
  document.documentElement.lang = next
}
</script>

<template>
  <section class="flex flex-col gap-3 rounded-xl border border-gray-200 p-4">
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
</template>
