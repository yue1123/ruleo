<!-- .vue 允许 export default；但 vue/component-api-style（来自 aa）要求 <script setup> / Composition API，Options API 的选项会报错 -->
<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'OptionsApi',
  // expect: vue/component-api-style
  data: () => ({ count: 0 }),
})
</script>

<template>
  <p>{{ count }}</p>
</template>
