<script setup lang="ts">
import { VueQueryDevtools } from '@tanstack/vue-query-devtools'

/** 导航里的调试页面；路径对应 src/pages/ 下的目录 */
const links = [
  { to: '/', label: '首页' },
  { to: '/tailwind', label: 'Tailwind 工具类' },
  { to: '/users', label: '用户（Query + MSW）' },
  { to: '/frame', label: '逐帧调度' },
] as const

/** 当前页面的链接样式；首页只在完全匹配时高亮，其他链接在子页面（如 /users/1）也高亮 */
const ACTIVE = 'font-semibold text-blue-600'
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col gap-6 p-6">
    <nav class="flex flex-wrap gap-3 text-sm">
      <RouterLink
        v-for="link in links"
        :key="link.to"
        :active-class="link.to === '/' ? '' : ACTIVE"
        class="text-gray-600"
        :exact-active-class="ACTIVE"
        :to="link.to"
      >
        {{ link.label }}
      </RouterLink>
    </nav>
    <RouterView />
  </div>
  <VueQueryDevtools />
</template>
