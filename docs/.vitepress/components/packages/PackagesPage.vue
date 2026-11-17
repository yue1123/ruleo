<script setup lang="ts">
import type { Component } from 'vue'

import { withBase } from 'vitepress'
import IconClock from '~icons/tabler/clock'
import IconSearch from '~icons/tabler/search'
import IconSearchOff from '~icons/tabler/search-off'
import { ref, watch, computed, onMounted } from 'vue'
import IconPackageOff from '~icons/tabler/package-off'
import IconPlugX from '~icons/tabler/plug-connected-x'
import IconSortByName from '~icons/tabler/sort-ascending-letters'

import type { PackagesData, PackageSummary } from './types'

import { formatSize } from './size'
import LocalDate from './LocalDate.vue'
import EmptyState from './EmptyState.vue'
import PackageName from './PackageName.vue'
import RelativeTime from './RelativeTime.vue'
import RegistrySetup from './RegistrySetup.vue'

const props = defineProps<{
  /** 构建时由 packages.data.ts 生成的包数据 */
  data: PackagesData
}>()

type SortKey = 'name' | 'recent'

const SORTS: { key: SortKey; label: string; icon: Component }[] = [
  { key: 'name', label: '按名称排序', icon: IconSortByName },
  { key: 'recent', label: '按最近发布排序', icon: IconClock },
]

const query = ref('')
const sort = ref<SortKey>('name')
/** 选中的 scope；空字符串表示全部 */
const scope = ref('')

const packages = computed<PackageSummary[]>(() =>
  props.data.status === 'ok' ? props.data.packages : [],
)

function isMatch(item: PackageSummary, words: string[]): boolean {
  const haystack = [item.name, item.description ?? '', ...item.keywords].join(' ').toLowerCase()
  return words.every((word) => haystack.includes(word))
}

/** 只有一个 scope 时不显示筛选 */
const scopes = computed(() => (props.data.status === 'ok' ? props.data.registry.scopes : []))

const shown = computed(() => {
  const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
  const list = packages.value.filter(
    (item) => (!scope.value || item.scope === scope.value) && isMatch(item, words),
  )
  return sort.value === 'recent'
    ? list.toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    : list
})

const npmrc = computed(() => {
  if (props.data.status !== 'ok') return ''
  const { scopes, registryUrl, authLine } = props.data.registry
  const lines = scopes.map((scope) => `${scope}:registry=${registryUrl}`)
  if (authLine) lines.push(authLine)
  return lines.join('\n')
})

// 搜索词和 scope 写进地址栏（?q=、?scope=），链接可以分享，从详情页返回时也能恢复
onMounted(() => {
  const parameters = new URLSearchParams(location.search)
  query.value = parameters.get('q') ?? ''
  scope.value = parameters.get('scope') ?? ''
})

watch([query, scope], ([q, selectedScope]) => {
  const url = new URL(location.href)
  for (const [key, value] of [
    ['q', q],
    ['scope', selectedScope],
  ] as const) {
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  history.replaceState(history.state, '', url)
})

const toolbar = ref<HTMLElement>()

/** 点击关键词：用它搜索；列表较长时把搜索栏滚回视野 */
function searchKeyword(keyword: string): void {
  query.value = keyword
  toolbar.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

function clearFilters(): void {
  query.value = ''
  scope.value = ''
}
</script>

<template>
  <EmptyState
    v-if="data.status === 'unconfigured'"
    class="standalone"
    :icon="IconPlugX"
    title="还没有配置包数据源"
  >
    <p>
      在 <code>docs/.env.local</code> 中设置 <code>GITLAB_API_URL</code>、<code
        >GITLAB_PACKAGES_GROUP</code
      >
      和 <code>GITLAB_PACKAGES_TOKEN</code>，然后重新启动文档站。
    </p>
  </EmptyState>

  <template v-else-if="packages.length === 0">
    <EmptyState class="standalone" :icon="IconPackageOff" title="还没有发布任何包">
      <p>包发布到 GitLab 包注册表后，会在文档站下次构建时出现在这里。</p>
    </EmptyState>
    <p class="updated">列表更新于 <LocalDate :value="data.generatedAt" />。</p>
  </template>

  <template v-else>
    <div ref="toolbar" class="toolbar">
      <label class="search">
        <IconSearch class="search-icon" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索包名、描述或关键词"
          aria-label="搜索包"
        />
      </label>
      <select v-if="scopes.length > 1" v-model="scope" class="scope" aria-label="按 scope 筛选">
        <option value="">全部 scope</option>
        <option v-for="item in scopes" :key="item" :value="item">{{ item }}</option>
      </select>
      <div class="sort" role="group" aria-label="排序">
        <button
          v-for="option in SORTS"
          :key="option.key"
          type="button"
          :aria-label="option.label"
          :title="option.label"
          :aria-pressed="sort === option.key"
          @click="sort = option.key"
        >
          <component :is="option.icon" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="status">
      <p class="count">
        <template v-if="shown.length === packages.length">{{ packages.length }} 个包</template>
        <template v-else>
          找到 {{ shown.length }} 个，共 {{ packages.length }} 个
          <button type="button" class="clear" @click="clearFilters">清除筛选</button>
        </template>
      </p>
      <!-- registry 每个项目只配置一次，放在这里作为一句提示，点开再看具体内容；用 div 而不是 p：里面有 dialog，p 不能包含它 -->
      <div class="first-time">第一次安装？<RegistrySetup :npmrc="npmrc" /></div>
    </div>

    <ul v-if="shown.length > 0" class="list">
      <li v-for="item in shown" :key="item.name">
        <div class="row">
          <span class="head">
            <a :href="withBase(`/packages/${item.slug}`)" class="name">
              <PackageName :name="item.name" />
            </a>
            <span class="version">{{ item.version }}</span>
          </span>
          <span v-if="item.description" class="description">{{ item.description }}</span>
          <span class="foot">
            <span class="keywords">
              <span v-if="item.deprecated" class="deprecated">已废弃</span>
              <button
                v-for="keyword in item.keywords"
                :key="keyword"
                type="button"
                class="keyword"
                :title="`搜索「${keyword}」`"
                @click="searchKeyword(keyword)"
              >
                {{ keyword }}
              </button>
            </span>
            <span class="meta">
              <span v-if="item.author">{{ item.author }}</span>
              <span v-if="item.license">{{ item.license }}</span>
              <span>{{ formatSize(item.unpackedSize) }}</span>
              <RelativeTime :value="item.publishedAt" />
            </span>
          </span>
        </div>
      </li>
    </ul>
    <EmptyState v-else :icon="IconSearchOff" title="没有符合条件的包">
      <p>
        换个关键词试试，或者
        <button type="button" class="clear-inline" @click="clearFilters">清除筛选</button>
      </p>
    </EmptyState>

    <p class="updated">
      列表更新于 <LocalDate :value="data.generatedAt" />，新发布的版本会在文档站下次构建后出现。
    </p>
  </template>
</template>

<style scoped>
/* 没有工具栏时，占位框直接接在页面标题下面 */
.standalone {
  margin-top: 48px;
}

/* 搜索与排序 */
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 24px;
  margin-top: 48px;
}

.search {
  display: flex;
  flex: 1 1 260px;
  align-items: center;
  gap: 8px;
  padding: 0 2px 8px;
  border-bottom: 1px solid var(--vp-c-divider);
  transition: border-color 0.2s;
}

.search:focus-within {
  border-color: var(--vp-c-text-1);
}

.search-icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--vp-c-text-3);
}

.search input {
  flex: 1;
  min-width: 0;
  background: none;
  color: var(--vp-c-text-1);
  font-size: 15px;
}

.search input::placeholder {
  color: var(--vp-c-text-3);
}

.search input:focus {
  outline: none;
}

.scope {
  padding: 2px 0;
  background: none;
  color: var(--vp-c-text-2);
  font-size: 14px;
  cursor: pointer;
}

.scope:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
}

.sort {
  display: flex;
  gap: 4px;
}

/* 排序是两个图标按钮，选中的一个有浅色底 */
.sort button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  color: var(--vp-c-text-3);
  transition:
    color 0.2s,
    background-color 0.2s;
}

.sort button svg {
  width: 18px;
  height: 18px;
}

.sort button:hover {
  color: var(--vp-c-text-1);
}

.sort button[aria-pressed='true'] {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-1);
}

.sort button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
}

.status {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  margin-top: 24px;
  color: var(--vp-c-text-3);
  font-size: 13px;
}

.count,
.first-time {
  margin: 0;
}

.clear {
  margin-left: 8px;
  color: var(--vp-c-brand-1);
  font-size: 13px;
}

/* 列表：只有包名是链接，层级只靠字号和颜色区分 */
.list {
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.list li {
  margin: 0;
}

.list li + li {
  border-top: 1px solid var(--vp-c-divider);
}

.row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 20px 0;
}

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.name {
  color: var(--vp-c-text-1);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.4;
  text-decoration: none;
  transition: color 0.2s;
}

/* 悬停时包名变成主题色 */
.name:hover {
  color: var(--vp-c-brand-1);
}

.name:focus-visible {
  border-radius: 2px;
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.version {
  flex: none;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.description {
  color: var(--vp-c-text-2);
  font-size: 15px;
  line-height: 1.6;
}

.foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  margin-top: 2px;
  color: var(--vp-c-text-3);
  font-size: 13px;
}

.keywords,
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
}

.keyword {
  color: inherit;
  font-size: inherit;
  transition: color 0.2s;
}

.keyword:hover {
  color: var(--vp-c-brand-1);
}

.keyword:focus-visible {
  border-radius: 2px;
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.deprecated {
  color: var(--vp-c-danger-1);
}

.clear-inline {
  color: var(--vp-c-brand-1);
  font-size: inherit;
}

.updated {
  margin-top: 40px;
  color: var(--vp-c-text-3);
  font-size: 13px;
}
</style>
