<script setup lang="ts">
const to = '/users'
</script>

<template>
  <!-- vue-router 全局注册的组件不用 import -->
  <RouterLink :to="to">用户</RouterLink>
  <router-link :to="to">用户</router-link>
  <RouterView />
  <!-- expect: vue/no-undef-components -->
  <UnknownCard />
</template>
