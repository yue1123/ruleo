<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  /** 占位图标（~icons/...） */
  icon: Component
  /** 一句话说明为什么是空的 */
  title: string
}>()
</script>

<template>
  <div class="empty-state">
    <span class="art" aria-hidden="true">
      <component :is="icon" />
    </span>
    <p class="title">{{ title }}</p>
    <div v-if="$slots.default" class="body"><slot /></div>
  </div>
</template>

<style scoped>
/* 空内容占位：虚线框 + 图标 + 说明，和列表占同样的位置 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
  padding: 56px 24px;
  border: 1px dashed var(--vp-c-border);
  border-radius: 12px;
  text-align: center;
}

.art {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin-bottom: 8px;
  border-radius: 50%;
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-3);
}

.art svg {
  width: 30px;
  height: 30px;
}

.title {
  margin: 0;
  color: var(--vp-c-text-1);
  font-size: 16px;
  font-weight: 600;
}

.body {
  max-width: 420px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.7;
}

.body :deep(p) {
  margin: 0;
}
</style>
