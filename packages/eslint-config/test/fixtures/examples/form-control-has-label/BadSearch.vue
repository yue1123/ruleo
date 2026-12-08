<script setup lang="ts">
const keyword = defineModel<string>({ required: true })
</script>

<template>
  <!-- placeholder 不算标签：输入后就消失，部分读屏软件也不读 -->
  <!-- expect: vuejs-accessibility/form-control-has-label -->
  <input v-model="keyword" type="search" placeholder="搜索用户" />
</template>
