<script setup lang="ts">
const emits = defineEmits<{ open: [] }>()
</script>

<template>
  <!-- expect: vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
  <div class="card" @click="emits('open')">查看详情</div>
</template>
