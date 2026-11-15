<script setup lang="ts">
import IconX from '~icons/tabler/x'
import IconCopy from '~icons/tabler/copy'
import IconCheck from '~icons/tabler/check'

defineProps<{
  /** 刚复制成功：显示对勾 */
  copied: boolean
  /** 刚复制失败：显示叉号 */
  failed?: boolean
}>()
</script>

<template>
  <span class="copy-icon" :class="{ copied, failed }">
    <IconCheck v-if="copied" aria-hidden="true" />
    <IconX v-else-if="failed" aria-hidden="true" />
    <IconCopy v-else aria-hidden="true" />
    <!-- 图标对读屏不可见，文字给读屏用；aria-live 让结果被读出来 -->
    <span class="visually-hidden" aria-live="polite">{{
      copied ? '已复制' : failed ? '复制失败，请手动选中复制' : '复制'
    }}</span>
  </span>
</template>

<style scoped>
.copy-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  color: var(--vp-c-text-3);
  transition: color 0.2s;
}

.copy-icon svg {
  width: 16px;
  height: 16px;
}

.copied {
  color: var(--vp-c-success-1);
}

.failed {
  color: var(--vp-c-danger-1);
}
</style>
