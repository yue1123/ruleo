<script setup lang="ts">
const keyword = defineModel<string>({ required: true })
</script>

<template>
  <!-- placeholder 不算标签：输入后就消失，部分读屏软件也不读 -->
  <!-- expect: vuejs-accessibility/form-control-has-label -->
  <input v-model="keyword" type="search" placeholder="搜索用户" />
  <!-- 没写 type 就是文本框，同样要有标签 -->
  <!-- expect: vuejs-accessibility/form-control-has-label -->
  <input v-model="keyword" />
</template>
