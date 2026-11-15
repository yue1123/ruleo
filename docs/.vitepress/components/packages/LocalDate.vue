<script setup lang="ts">
import { ref, onMounted } from 'vue'

import { formatUtcDate, formatLocalDate } from './time'

const props = defineProps<{
  /** ISO 8601 时间 */
  value: string
}>()

// 服务端渲染写 UTC 日期，挂载后换成读者本地时区的日期（原因见 time.ts）
const label = ref(formatUtcDate(props.value))

onMounted(() => {
  label.value = formatLocalDate(props.value)
})
</script>

<template>
  <time :datetime="value">{{ label }}</time>
</template>
