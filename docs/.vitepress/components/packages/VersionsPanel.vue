<script setup lang="ts">
import { ref, computed } from 'vue'
import { valid, satisfies, validRange } from 'semver'

import type { PackageVersionView } from './types'

import LocalDate from './LocalDate.vue'

const props = defineProps<{
  /** 全部版本，新的在前 */
  versions: PackageVersionView[]
}>()

const range = ref('')
const showDeprecated = ref(false)

const tagged = computed(() =>
  props.versions.flatMap((item) => item.tags.map((tag) => ({ tag, ...item }))),
)

const deprecatedCount = computed(() => props.versions.filter((item) => item.deprecated).length)

/** 输入是合法的 semver 范围（如 `^1.0`、`>=2`）时按范围过滤，否则按文字匹配 */
const history = computed(() => {
  const input = range.value.trim()
  const isRange = input !== '' && validRange(input, { loose: true }) !== null
  return props.versions.filter((item) => {
    if (input === '' && !showDeprecated.value && item.deprecated) return false
    if (input === '') return true
    if (isRange && valid(item.version, { loose: true })) {
      return satisfies(item.version, input, { includePrerelease: true, loose: true })
    }
    return item.version.includes(input)
  })
})
</script>

<template>
  <section v-if="tagged.length > 0" class="group">
    <h3>dist-tag</h3>
    <ul class="rows">
      <li v-for="item in tagged" :key="item.tag">
        <span class="tag">{{ item.tag }}</span>
        <span class="version">{{ item.version }}</span>
        <LocalDate :value="item.publishedAt" class="date" />
      </li>
    </ul>
  </section>

  <section class="group">
    <h3>
      版本历史 <span class="count">{{ versions.length }}</span>
    </h3>
    <input
      v-model="range"
      class="filter"
      type="search"
      placeholder="按版本范围过滤，如 ^1.0 或 >=2"
      aria-label="按版本范围过滤"
    />
    <ul v-if="history.length > 0" class="rows">
      <li v-for="item in history" :key="item.version">
        <span class="version">
          {{ item.version }}
          <span v-if="item.deprecated" class="deprecated" :title="item.deprecated">已废弃</span>
        </span>
        <span class="tags">{{ item.tags.join(' ') }}</span>
        <LocalDate :value="item.publishedAt" class="date" />
      </li>
    </ul>
    <p v-else class="empty">没有符合「{{ range }}」的版本。</p>
    <button
      v-if="deprecatedCount > 0 && range === ''"
      type="button"
      class="toggle"
      @click="showDeprecated = !showDeprecated"
    >
      {{ showDeprecated ? '隐藏已废弃的版本' : `显示 ${deprecatedCount} 个已废弃的版本` }}
    </button>
  </section>
</template>

<style scoped>
.group + .group {
  margin-top: 40px;
}

h3 {
  margin: 0 0 12px;
  font-size: 16px;
}

.count {
  margin-left: 4px;
  color: var(--vp-c-text-3);
  font-weight: 400;
}

.filter {
  width: 100%;
  max-width: 360px;
  margin-bottom: 8px;
  padding: 6px 0;
  border-bottom: 1px solid var(--vp-c-divider);
  background: none;
  color: var(--vp-c-text-1);
  font-size: 14px;
  transition: border-color 0.2s;
}

.filter:focus {
  border-color: var(--vp-c-text-1);
  outline: none;
}

.filter::placeholder {
  color: var(--vp-c-text-3);
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.rows li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 24px;
  align-items: baseline;
  margin: 0;
  padding: 10px 0;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.rows li:has(.tag) {
  grid-template-columns: 96px minmax(0, 1fr) auto;
}

.tag {
  color: var(--vp-c-brand-1);
}

.tags {
  color: var(--vp-c-brand-1);
  font-size: 13px;
}

.deprecated {
  margin-left: 8px;
  color: var(--vp-c-danger-1);
  font-size: 12px;
}

time {
  color: var(--vp-c-text-3);
}

.empty {
  color: var(--vp-c-text-3);
  font-size: 14px;
}

.toggle {
  margin-top: 12px;
  color: var(--vp-c-brand-1);
  font-size: 13px;
}
</style>
