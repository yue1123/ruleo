<!-- 应当零报错：.vue 允许 Options API 的 export default -->
<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'OptionsApi',
  data: () => ({ count: 0 }),
})
</script>

<template>
  <p>{{ count }}</p>
</template>
