<script setup lang="ts">
import { computed } from 'vue'

import { splitName } from './name'

const props = defineProps<{
  /** 完整包名，如 `@scope/name` */
  name: string
}>()

const parts = computed(() => splitName(props.name))
</script>

<template>
  <span class="package-name"
    ><span v-if="parts.scope" class="scope">{{ parts.scope }}</span
    ><wbr /><span class="base">{{ parts.base }}</span></span
  >
</template>

<style scoped>
/* 放不下时整个名字换到下一行（在 scope 后的 <wbr> 处），名字本身超过一行才断开 */
.base {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
}
</style>
