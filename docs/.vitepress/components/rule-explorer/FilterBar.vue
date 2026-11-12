<script setup lang="ts">
defineProps<{
  /** 搜索框的占位文字 */
  placeholder: string
  /** 筛选后的数量 */
  shown: number
  /** 总数 */
  total: number
  /** 数量的单位（如「条规则」） */
  unit: string
}>()

defineEmits<{ reset: [] }>()

const query = defineModel<string>({ required: true })
</script>

<template>
  <div class="search-bar">
    <input
      v-model="query"
      class="search"
      type="search"
      :placeholder="placeholder"
      :aria-label="placeholder"
    />
  </div>
  <div class="filters">
    <slot />
  </div>

  <p class="summary">
    显示 {{ shown }} / {{ total }} {{ unit }}
    <button v-if="shown !== total" type="button" class="reset" @click="$emit('reset')">
      清除筛选
    </button>
  </p>

  <p v-if="shown === 0" class="empty">没有匹配的结果，换个关键词试试。</p>
</template>

<style scoped>
.search-bar {
  padding: 12px 0 0;
  background: var(--vp-c-bg);
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 0 12px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.search {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-alt);
  color: var(--vp-c-text-1);
  font-size: 14px;
  transition: border-color 0.15s;
}

.search:focus {
  border-color: var(--vp-c-brand-1);
  outline: none;
}

.summary {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0;
  color: var(--vp-c-text-3);
  font-size: 13px;
}

.reset {
  color: var(--vp-c-brand-1);
  font-size: 13px;
}

.empty {
  padding: 48px 0;
  color: var(--vp-c-text-3);
  text-align: center;
}

/* 宽屏时搜索框吸顶（筛选按钮太高，跟随页面滚动）；窄屏上都跟随滚动 */
@media (min-width: 960px) {
  .search-bar {
    padding-bottom: 8px;
    position: sticky;
    top: var(--vp-nav-height);
    z-index: 10;
  }
}
</style>
