<script setup lang="ts" generic="T extends string">
defineProps<{
  /** 这组选项的名称，同时作为无障碍标签 */
  label?: string
  /** 可选项：值、显示文字和可选的计数 */
  options: { value: T; label: string; count?: number }[]
}>()

const model = defineModel<T>({ required: true })
</script>

<template>
  <div class="chips" role="group" :aria-label="label">
    <span v-if="label" class="label">{{ label }}</span>
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :class="{ selected: model === option.value }"
      :aria-pressed="model === option.value"
      @click="model = option.value"
    >
      {{ option.label
      }}<span v-if="option.count !== undefined" class="count">{{ option.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.label {
  margin-right: 4px;
  color: var(--vp-c-text-3);
  font-size: 13px;
}

button {
  padding: 2px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 14px;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 22px;
  transition:
    border-color 0.15s,
    color 0.15s,
    background-color 0.15s;
}

button:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

button.selected {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.count {
  margin-left: 6px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}
</style>
