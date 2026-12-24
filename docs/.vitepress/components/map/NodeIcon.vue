<script setup lang="ts">
import { computed } from 'vue'

import type { IconName } from './types'

import { NODE_ICONS } from './icons'

const props = defineProps<{
  /** 图标的名字 */
  name: IconName
}>()

const icon = computed(() => NODE_ICONS[props.name])
</script>

<template>
  <!-- 旁边就是名字，图标不用再念一遍 -->
  <component
    :is="icon.component"
    class="node-icon"
    :style="{ '--icon': icon.color }"
    aria-hidden="true"
  />
</template>

<style scoped>
/* 不写颜色的跟着分支；详情面板里没有分支颜色，用文字的颜色 */
.node-icon {
  width: 20px;
  height: 20px;
  color: var(--icon, var(--branch, var(--vp-c-text-2)));
}

/* 品牌色是按白底选的，深色下调亮 */
.dark .node-icon {
  color: color-mix(in srgb, var(--icon, var(--branch, var(--vp-c-text-1))) 68%, white);
}
</style>
