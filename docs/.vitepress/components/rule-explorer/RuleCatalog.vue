<script setup lang="ts">
import { ref, watch, computed, nextTick } from 'vue'

import type { Tool, FileKindView, CatalogRuleView, RuleExampleView } from './types'

import { TOOL_LABEL } from './types'
import { ruleAnchor } from './anchors'
import FilterBar from './FilterBar.vue'
import FilterChips from './FilterChips.vue'
import RuleExampleCard from './RuleExampleCard.vue'

const props = defineProps<{
  /** 文件类型（用于按文件类型筛选） */
  kinds: FileKindView[]
  /** 全部规则 */
  rules: CatalogRuleView[]
  /** 规则的正反例 */
  examples: RuleExampleView[]
  /** 需要展开并滚动到的规则（来自 URL 中的 #rule-xxx） */
  focus: string | undefined
}>()

const ALL = 'all'
const WITH_EXAMPLES = 'with-examples'

const TOOLS: { value: Tool | typeof ALL; label: string }[] = [
  { value: ALL, label: '全部' },
  { value: 'oxlint', label: TOOL_LABEL.oxlint },
  { value: 'eslint', label: TOOL_LABEL.eslint },
]

const query = ref('')
const plugin = ref(ALL)
const tool = ref<Tool | typeof ALL>(ALL)
const kind = ref(ALL)
const example = ref(ALL)
const expanded = ref(new Set<string>())

const kindLabel = computed(() => new Map(props.kinds.map((k) => [k.id, k.label])))
const exampleById = computed(() => new Map(props.examples.map((example) => [example.id, example])))

const plugins = computed(() => {
  const counts = new Map<string, number>()
  for (const rule of props.rules) counts.set(rule.plugin, (counts.get(rule.plugin) ?? 0) + 1)
  const sorted = [...counts].toSorted((a, b) => b[1] - a[1])
  return [
    { value: ALL, label: '全部', count: props.rules.length },
    ...sorted.map(([name, count]) => ({ value: name, label: name, count })),
  ]
})

const kindOptions = computed(() => [
  { value: ALL, label: '全部' },
  ...props.kinds.map((k) => ({ value: k.id, label: k.label })),
])

const exampleOptions = computed(() => [
  { value: ALL, label: '全部' },
  {
    value: WITH_EXAMPLES,
    label: '有正反例',
    count: props.rules.filter((rule) => rule.examples.length > 0).length,
  },
])

/** 当前文件类型筛选下，这条规则的设置 */
function usagesOf(rule: CatalogRuleView) {
  return kind.value === ALL
    ? rule.usages
    : rule.usages.filter((usage) => usage.kinds.includes(kind.value))
}

function toolsOf(rule: CatalogRuleView): Tool[] {
  return [...new Set(usagesOf(rule).map((usage) => usage.tool))].toSorted((a, b) =>
    a.localeCompare(b),
  )
}

function isWarn(rule: CatalogRuleView): boolean {
  return usagesOf(rule).some((usage) => usage.severity === 'warn')
}

function kindsText(rule: CatalogRuleView): string {
  const kinds = new Set(rule.usages.flatMap((usage) => usage.kinds))
  if (kinds.size === props.kinds.length) return '所有文件'
  const included = props.kinds.filter((k) => kinds.has(k.id)).map((k) => k.label)
  const excluded = props.kinds.filter((k) => !kinds.has(k.id)).map((k) => k.label)
  // 大多数文件都生效时，列出例外更短
  return excluded.length < included.length
    ? `除 ${excluded.join('、')} 外的所有文件`
    : included.join(' · ')
}

/** 把说明里用反引号包起来的部分渲染成行内代码 */
function splitCode(text: string): { text: string; code: boolean }[] {
  return text
    .split('`')
    .map((part, index) => ({ text: part, code: index % 2 === 1 }))
    .filter((part) => part.text !== '')
}

function isMatch(rule: CatalogRuleView, keyword: string): boolean {
  if (!keyword) return true
  return [rule.name, rule.descriptionZh ?? '', rule.description ?? ''].some((text) =>
    text.toLowerCase().includes(keyword),
  )
}

const visible = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return props.rules.filter(
    (rule) =>
      usagesOf(rule).length > 0 &&
      (plugin.value === ALL || rule.plugin === plugin.value) &&
      (tool.value === ALL || toolsOf(rule).includes(tool.value)) &&
      (example.value === ALL || rule.examples.length > 0) &&
      isMatch(rule, keyword),
  )
})

function reset(): void {
  query.value = ''
  plugin.value = ALL
  tool.value = ALL
  kind.value = ALL
  example.value = ALL
}

function toggle(name: string): void {
  const next = new Set(expanded.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  expanded.value = next
}

// 只看有正反例时，直接展开这些规则的例子
watch(example, (value) => {
  if (value !== WITH_EXAMPLES) return
  const names = props.rules.filter((rule) => rule.examples.length > 0).map((rule) => rule.name)
  expanded.value = new Set([...expanded.value, ...names])
})

// 从 URL 打开某条规则：清空筛选保证它可见，展开并滚动过去
watch(
  () => props.focus,
  async (name) => {
    if (!name) return
    reset()
    expanded.value = new Set([...expanded.value, name])
    await nextTick()
    document.querySelector(`#${CSS.escape(ruleAnchor(name))}`)?.scrollIntoView({ block: 'start' })
  },
  { immediate: true },
)
</script>

<template>
  <section>
    <FilterBar
      v-model="query"
      placeholder="搜索规则名或说明，如 no-explicit-any、import"
      :shown="visible.length"
      :total="rules.length"
      unit="条规则"
      @reset="reset"
    >
      <FilterChips v-model="plugin" label="插件" :options="plugins" />
      <FilterChips v-model="kind" label="文件类型" :options="kindOptions" />
      <FilterChips v-model="tool" label="执行者" :options="TOOLS" />
      <FilterChips v-model="example" label="正反例" :options="exampleOptions" />
    </FilterBar>

    <ul class="list">
      <li
        v-for="rule in visible"
        :id="ruleAnchor(rule.name)"
        :key="rule.name"
        class="row"
        :class="[{ open: expanded.has(rule.name) }]"
      >
        <button
          type="button"
          class="row-head"
          :aria-expanded="expanded.has(rule.name)"
          @click="toggle(rule.name)"
        >
          <span class="caret" aria-hidden="true">›</span>
          <span class="main">
            <span class="name-line">
              <code class="name">{{ rule.name }}</code>
              <span v-for="t in toolsOf(rule)" :key="t" class="badge" :class="[t]">
                {{ TOOL_LABEL[t] }}
              </span>
              <span v-if="isWarn(rule)" class="badge warn">warn</span>
              <span v-if="rule.fixable" class="badge plain" title="可用 pnpm lint:fix 自动修复">
                可自动修复
              </span>
              <span v-if="rule.examples.length > 0" class="badge example">正反例</span>
              <span v-if="rule.deprecated" class="badge plain">已废弃</span>
            </span>
            <span
              v-if="rule.descriptionZh ?? rule.description"
              class="description"
              :title="rule.descriptionZh ? rule.description : undefined"
              ><template
                v-for="(part, index) in splitCode(rule.descriptionZh ?? rule.description ?? '')"
                :key="index"
                ><code v-if="part.code" class="inline-code">{{ part.text }}</code
                ><template v-else>{{ part.text }}</template></template
              ></span
            >
            <span class="kinds">{{ kindsText(rule) }}</span>
          </span>
        </button>

        <div v-if="expanded.has(rule.name)" class="details">
          <template v-for="id in rule.examples" :key="id">
            <RuleExampleCard v-if="exampleById.get(id)" :example="exampleById.get(id)!" />
          </template>
          <div class="usages">
            <table>
              <thead>
                <tr>
                  <th>文件类型</th>
                  <th>执行者</th>
                  <th>级别</th>
                  <th>选项</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(usage, index) in rule.usages" :key="index">
                  <td>{{ usage.kinds.map((id) => kindLabel.get(id) ?? id).join('、') }}</td>
                  <td>{{ TOOL_LABEL[usage.tool] }}</td>
                  <td>{{ usage.severity }}</td>
                  <td>
                    <pre v-if="usage.options" class="options">{{ usage.options }}</pre>
                    <span v-else class="muted">默认</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p class="links">
            <a v-if="rule.url" :href="rule.url" target="_blank" rel="noopener noreferrer"
              >官方文档 ↗</a
            >
            <a :href="`#${ruleAnchor(rule.name)}`">本条链接</a>
          </p>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  margin: 0;
  border-bottom: 1px solid var(--vp-c-divider);
  /* 留出吸顶搜索框的高度 */
  scroll-margin-top: calc(var(--vp-nav-height) + 72px);
}

.row-head {
  display: flex;
  gap: 10px;
  width: 100%;
  padding: 12px 4px;
  text-align: left;
  transition: background-color 0.15s;
}

.row-head:hover {
  background: var(--vp-c-default-soft);
}

.caret {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 22px;
  color: var(--vp-c-text-3);
  font-size: 18px;
  line-height: 1;
  transition: transform 0.15s;
}

.row.open .caret {
  transform: rotate(90deg);
}

.main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.name-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.name {
  margin-right: 4px;
  padding: 0;
  background: none;
  color: var(--vp-c-text-1);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.badge {
  padding: 0 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
}

.badge.oxlint {
  color: var(--vp-c-indigo-1);
  background: var(--vp-c-indigo-soft);
}

.badge.eslint {
  color: var(--vp-c-purple-1);
  background: var(--vp-c-purple-soft);
}

.badge.warn {
  color: var(--vp-c-warning-1);
  background: var(--vp-c-warning-soft);
}

.badge.example {
  color: var(--vp-c-success-1);
  background: var(--vp-c-success-soft);
}

.badge.plain {
  color: var(--vp-c-text-2);
  background: var(--vp-c-default-soft);
  font-weight: 500;
}

.description {
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.6;
}

.inline-code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-code-bg);
  color: var(--vp-code-color);
  font-size: 0.875em;
}

.kinds {
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.details {
  padding: 4px 4px 20px 26px;
}

.usages {
  overflow-x: auto;
}

/* 覆盖 VitePress 正文表格样式 */
.usages table {
  display: table;
  width: 100%;
  margin: 0;
  font-size: 13px;
}

.usages th,
.usages td {
  padding: 6px 10px;
  vertical-align: top;
}

.options {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre;
}

.muted {
  color: var(--vp-c-text-3);
}

.links {
  display: flex;
  gap: 16px;
  margin: 10px 0 0;
  font-size: 13px;
}
</style>
