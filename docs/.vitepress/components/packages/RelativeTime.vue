<script setup lang="ts">
import { ref, onMounted } from 'vue'

import { formatUtcDate, formatRelative, formatLocalDate } from './time'

const props = defineProps<{
  /** ISO 8601 时间 */
  value: string
}>()

// 服务端渲染时写 UTC 日期，挂载后再换成相对时间，悬停提示读者本地的日期：
// 构建时算相对时间会随时间变得不准，按构建机器的时区算日期又可能和读者不一致，两者都会引起 hydration 不一致
const label = ref(formatUtcDate(props.value))
const title = ref(formatUtcDate(props.value))

onMounted(() => {
  label.value = formatRelative(props.value)
  title.value = formatLocalDate(props.value)
})
</script>

<template>
  <time :datetime="value" :title="title">{{ label }}</time>
</template>
