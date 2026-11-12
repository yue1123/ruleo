<script setup lang="ts">
import { ref } from 'vue'

import type { RuleExampleView } from './types'

import CodeView from './CodeView.vue'

defineProps<{
  /** 要展示的正反例 */
  example: RuleExampleView
}>()

type Mode = 'bad' | 'both' | 'good'

const MODES: { value: Mode; label: string }[] = [
  { value: 'both', label: '对照' },
  { value: 'bad', label: '不期望' },
  { value: 'good', label: '期望' },
]

const mode = ref<Mode>('both')
</script>

<template>
  <article class="card">
    <header class="head">
      <div class="title-row">
        <h3 class="title">{{ example.title }}</h3>
        <span class="category">{{ example.category }}</span>
      </div>
      <p class="description">{{ example.description }}</p>
    </header>

    <div class="switch" role="tablist" aria-label="显示方式">
      <button
        v-for="item in MODES"
        :key="item.value"
        type="button"
        role="tab"
        :aria-selected="mode === item.value"
        :class="{ selected: mode === item.value }"
        @click="mode = item.value"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="panes" :class="[mode]">
      <CodeView v-if="mode !== 'good'" kind="bad" :sample="example.bad" />
      <CodeView v-if="mode !== 'bad'" kind="good" :sample="example.good" />
    </div>
  </article>
</template>

<style scoped>
.card {
  padding: 4px 0 16px;
}

.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.title {
  margin: 0;
  padding: 0;
  border: none;
  font-size: 16px;
  font-weight: 600;
  line-height: 28px;
}

.category {
  padding: 0 8px;
  border-radius: 10px;
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-2);
  font-size: 12px;
  line-height: 20px;
}

.description {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.7;
}

.switch {
  display: inline-flex;
  margin: 14px 0 12px;
  padding: 3px;
  border-radius: 8px;
  background: var(--vp-c-default-soft);
}

.switch button {
  padding: 4px 14px;
  border-radius: 6px;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 20px;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.switch button:hover {
  color: var(--vp-c-text-1);
}

.switch button.selected {
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  box-shadow: var(--vp-shadow-1);
}

.panes {
  display: grid;
  gap: 16px;
}

@media (min-width: 960px) {
  .panes.both {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
