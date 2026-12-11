<script setup lang="ts">
import { VueQueryDevtools } from '@tanstack/vue-query-devtools'

/** 导航里的调试页面；name 是 src/pages/ 下的页面生成的路由名（大驼峰，首页是 Root） */
const links = [
  { name: 'Root', label: '首页' },
  { name: 'Tailwind', label: 'Tailwind 工具类' },
  { name: 'Users', label: '用户（Query + MSW）' },
  { name: 'Frame', label: '逐帧调度' },
] as const

/** 当前页面的链接样式；首页只在完全匹配时高亮，其他链接在子页面（如 /users/1）也高亮 */
const ACTIVE = 'font-semibold text-blue-600'
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col gap-6 p-6">
    <nav class="flex flex-wrap gap-3 text-sm">
      <RouterLink
        v-for="link in links"
        :key="link.name"
        :active-class="link.name === 'Root' ? '' : ACTIVE"
        class="text-gray-600"
        :exact-active-class="ACTIVE"
        :to="{ name: link.name }"
      >
        {{ link.label }}
      </RouterLink>
    </nav>
    <RouterView />
  </div>
  <VueQueryDevtools />
</template>
