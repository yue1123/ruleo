<script setup lang="ts">
defineProps<{
  /** 是否选中 */
  active: boolean
}>()
</script>

<template>
  <div class="card-box">
    <button class="hit-x-2 hit-y-1.5" type="button">合法</button>
    <!-- expect: ruleo/no-hit-area-after -->
    <button class="hit-x-2" :class="{ 'after:content-[\'x\']': active }" type="button">
      静态 class 和 :class 合在一起看
    </button>
    <!-- expect: better-tailwindcss/no-unknown-classes -->
    <button class="hit-y-foo" type="button">数值写错</button>
    <!-- expect: better-tailwindcss/no-unknown-classes -->
    <button class="hit-x-[red]" type="button">任意值不是长度</button>
    <!-- expect: better-tailwindcss/no-deprecated-classes, better-tailwindcss/enforce-canonical-classes -->
    <button class="flex-grow card-box" type="button">
      v3 的旧类名；组件自己的 card-box 不受影响
    </button>
    <span class="hit-count">项目自己的 hit-count 不会被当成写错的热区</span>
  </div>
</template>

<style scoped>
/* 组件自己定义的类名：no-unknown-classes 只查 hit-*，不会误报 */
.card-box {
  padding: 8px;
}

.hit-count {
  color: red;
}
</style>
