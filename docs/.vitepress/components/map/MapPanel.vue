<script setup lang="ts">
import { computed } from 'vue'
import IconX from '~icons/tabler/x'
import { withBase } from 'vitepress'

import type { EdgeView, NodeView, TourView, ProjectId, ProjectView, MapViewOption } from './types'

import { isMono } from './sizes'
import { fullName } from './names'
import NodeIcon from './NodeIcon.vue'
import { useCopy } from '../packages/copy'
import CopyIcon from '../packages/CopyIcon.vue'

const props = defineProps<{
  /** 图上的节点和关系，思维导图和项目各有一份 */
  nodesById: ReadonlyMap<string, NodeView>
  /** 两头都在图上的关系 */
  edges: EdgeView[]
  /** 可以走的路线 */
  tours: TourView[]
  /** 全部的完整项目 */
  projects: ProjectView[]
  /** 正在看的项目；看思维导图时是 undefined */
  project: ProjectView | undefined
  /** 当前视图，没选任何东西时说明它 */
  view: MapViewOption
  /** 正在查看的节点 */
  node: NodeView | undefined
  /** 它在导图的哪里，比如「共享包 / 配置预设」 */
  where: string
  /** 正在走的路线 */
  tour: TourView | undefined
  /** 路线走到第几步，从 0 开始 */
  step: number
  /** 搜索到的节点；没在搜索时是 undefined */
  matches: NodeView[] | undefined
}>()

const emits = defineEmits<{
  select: [id: string]
  startTour: [id: string]
  openProject: [id: ProjectId]
  go: [step: number]
  close: []
}>()

const { copied, failed, copy } = useCopy()

interface Relation {
  key: string
  other: NodeView
  note: string
}

function toRelations(edges: EdgeView[], end: 'from' | 'to'): Relation[] {
  return edges.flatMap((edge) => {
    const other = props.nodesById.get(edge[end])
    return other ? { key: `${edge.kind}:${other.id}`, other, note: edge.note } : []
  })
}

/** 在思维导图里选中了一个完整的项目 */
const wholeProject = computed(() =>
  props.project ? undefined : props.projects.find(({ files }) => files.node === props.node?.id),
)

/** 思维导图里，从通用的节点看过去的项目文件：两个项目多半一样，不逐条解释，另外列名字 */
function isProjectFile(id: string): boolean {
  const isShared = !props.project && props.node?.project === undefined
  return isShared && props.nodesById.get(id)?.project !== undefined
}

/** 箭头指出去的和指进来的分两组 */
const relationGroups = computed(() => {
  // 整个项目的关系太多，按来源、关卡和命令列名字
  if (wholeProject.value) return []
  const id = props.node?.id
  const outgoing = props.edges.filter((edge) => edge.from === id && !isProjectFile(edge.to))
  const incoming = props.edges.filter((edge) => edge.to === id && !isProjectFile(edge.from))
  return [
    { label: '从这里出发', relations: toRelations(outgoing, 'to') },
    { label: '指向这里', relations: toRelations(incoming, 'from') },
  ].filter((group) => group.relations.length > 0)
})

/** 只列名字、点了能跳过去的几组 */
const nameGroups = computed(() => {
  if (wholeProject.value) {
    return wholeProject.value.columns.map(({ label, items }) => ({
      label,
      nodes: items.flatMap((item) => props.nodesById.get(item.node ?? '') ?? []),
    }))
  }
  const id = props.node?.id
  const others = props.edges
    .filter((edge) => edge.from === id || edge.to === id)
    .map((edge) => (edge.from === id ? edge.to : edge.from))
    .filter((other) => isProjectFile(other))
  const files = [...new Set(others)].flatMap((other) => props.nodesById.get(other) ?? [])
  return props.projects
    .map((project) => ({
      label: `在 ${project.label} 里`,
      nodes: files.filter((file) => file.project === project.id),
    }))
    .filter((group) => group.nodes.length > 0)
})

function projectName(node: NodeView): string {
  return props.projects.find((project) => project.id === node.project)?.label ?? ''
}

const currentStep = computed(() => props.tour?.steps[props.step])

function stepName(id: string): string {
  const node = props.nodesById.get(id)
  return node ? fullName(node) : ''
}

const stepNode = computed(() => props.nodesById.get(currentStep.value?.node ?? ''))

const LEGEND = [
  { shape: 'file', text: '项目里的文件' },
  { shape: 'package', text: '仓库里的包' },
  { shape: 'command', text: 'ruleo 的命令' },
  { shape: 'gate', text: '检查的关卡' },
  { shape: 'external', text: '仓库外面的东西' },
] as const

const TIPS = [
  { action: '看关系', text: '鼠标放到节点或文件上；点一下固定住，同时看说明' },
  { action: '展开', text: '点圆圈里的数字，或文件树里目录前面的箭头' },
  { action: '挪动节点', text: '按住拖动，下面的节点跟着走；键盘用 Shift + 方向键' },
  { action: '移动画布', text: '拖动空白处，或用滚轮、触控板' },
  { action: '缩放', text: '双指捏合，或按住 Ctrl / ⌘ 滚动滚轮' },
  { action: '分享', text: '选好视图、节点或路线后复制地址，打开就是同一处' },
]
</script>

<template>
  <!-- 路线 -->
  <section v-if="tour && currentStep" class="panel" aria-label="路线">
    <header class="head">
      <p class="where">{{ tour.title }}，第 {{ step + 1 }} 步，共 {{ tour.steps.length }} 步</p>
      <button type="button" class="close" aria-label="退出路线" @click="emits('close')">
        <IconX aria-hidden="true" />
      </button>
    </header>
    <div class="body" aria-live="polite">
      <p class="title" :class="{ mono: stepNode && isMono(stepNode.shape) }">
        {{ stepNode && fullName(stepNode) }}
      </p>
      <p class="summary">{{ currentStep.text }}</p>
      <pre v-if="currentStep.code" class="code"><code>{{ currentStep.code }}</code></pre>
    </div>
    <div class="steps">
      <button type="button" class="plain" :disabled="step === 0" @click="emits('go', step - 1)">
        上一步
      </button>
      <button
        v-if="step < tour.steps.length - 1"
        type="button"
        class="primary"
        @click="emits('go', step + 1)"
      >
        下一步
      </button>
      <button v-else type="button" class="primary" @click="emits('close')">走完了</button>
    </div>
    <ol class="track">
      <li v-for="(item, index) in tour.steps" :key="index">
        <button
          type="button"
          :class="{ current: index === step, done: index < step }"
          :aria-current="index === step ? 'step' : undefined"
          @click="emits('go', index)"
        >
          {{ stepName(item.node) }}
        </button>
      </li>
    </ol>
  </section>

  <!-- 节点详情 -->
  <section v-else-if="node" class="panel" aria-label="详情">
    <header class="head">
      <p class="where">{{ where }}</p>
      <button type="button" class="close" aria-label="关闭详情" @click="emits('close')">
        <IconX aria-hidden="true" />
      </button>
    </header>
    <p class="title" :class="{ mono: isMono(node.shape) }">
      <NodeIcon v-if="node.icon" class="title-icon" :name="node.icon" />{{ fullName(node) }}
    </p>
    <p v-if="node.path && node.path !== '.'" class="path">{{ node.path }}/</p>
    <p v-if="node.aliases" class="path">也可以写成 ruleo {{ node.aliases.join('、') }}</p>
    <p class="summary">{{ node.summary }}</p>
    <button
      v-if="wholeProject"
      type="button"
      class="primary wide"
      @click="emits('openProject', wholeProject.id)"
    >
      单独看这个项目
    </button>

    <div v-if="node.code" class="code-block">
      <div class="code-head">
        <span>{{ node.code.title }}</span>
        <button type="button" @click="copy(node.id, node.code.text)">
          <CopyIcon :copied="copied === node.id" :failed="failed === node.id" />
        </button>
      </div>
      <pre class="code"><code>{{ node.code.text }}</code></pre>
    </div>

    <div v-for="fact in node.facts" :key="fact.label" class="group">
      <p class="group-title">{{ fact.label }}</p>
      <ul class="tags">
        <li v-for="item in fact.items" :key="item">{{ item }}</li>
      </ul>
    </div>

    <div v-for="group in relationGroups" :key="group.label" class="group">
      <p class="group-title">{{ group.label }}</p>
      <ul class="relations">
        <li v-for="relation in group.relations" :key="relation.key">
          <button type="button" @click="emits('select', relation.other.id)">
            <span class="relation-name">{{ fullName(relation.other) }}</span>
            <span class="relation-note">{{ relation.note }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div v-for="group in nameGroups" :key="group.label" class="group">
      <p class="group-title">{{ group.label }}</p>
      <ul class="tags">
        <li v-for="other in group.nodes" :key="other.id">
          <button type="button" @click="emits('select', other.id)">{{ fullName(other) }}</button>
        </li>
      </ul>
    </div>

    <div v-if="node.links.length > 0" class="group">
      <p class="group-title">文档</p>
      <ul class="links">
        <li v-for="link in node.links" :key="link.href">
          <a :href="withBase(link.href)">{{ link.text }}</a>
        </li>
      </ul>
    </div>
  </section>

  <!-- 搜索结果 -->
  <section v-else-if="matches" class="panel" aria-label="搜索结果">
    <p class="title">{{ matches.length > 0 ? `找到 ${matches.length} 个` : '没有找到' }}</p>
    <p v-if="matches.length === 0" class="summary">
      换个词试试，比如工具名 eslint、命令 check，或者想做的事：分层、提交、升级。
    </p>
    <ul v-else class="relations">
      <li v-for="match in matches" :key="match.id">
        <button type="button" @click="emits('select', match.id)">
          <span class="relation-name">{{ fullName(match) }}</span>
          <span class="relation-note">
            {{ !project && match.project ? `${projectName(match)}：` : '' }}{{ match.caption }}
          </span>
        </button>
      </li>
    </ul>
  </section>

  <!-- 什么都没选 -->
  <section v-else class="panel" aria-label="说明">
    <header class="head">
      <p class="title">{{ project?.label ?? view.label }}</p>
      <button type="button" class="close guide-close" aria-label="收起说明" @click="emits('close')">
        <IconX aria-hidden="true" />
      </button>
    </header>
    <p class="summary">{{ project?.description ?? view.description }}</p>
    <div class="group">
      <p class="group-title">跟着走一遍</p>
      <ul class="relations">
        <li v-for="item in tours" :key="item.id">
          <button type="button" @click="emits('startTour', item.id)">
            <span class="tour-name">{{ item.title }}</span>
            <span class="relation-note">{{ item.description }}，{{ item.steps.length }} 步</span>
          </button>
        </li>
      </ul>
    </div>
    <div class="group">
      <p class="group-title">图例</p>
      <ul class="legend">
        <li v-for="item in LEGEND" :key="item.shape">
          <span class="swatch" :class="item.shape" aria-hidden="true" />{{ item.text }}
        </li>
      </ul>
      <p class="hint">
        实线是分支，带箭头的虚线是关系：从使用的一方指向被用到的一方，关卡之间是先后顺序。
      </p>
    </div>
    <div class="group desktop-only">
      <p class="group-title">怎么操作</p>
      <ul class="tips">
        <li v-for="tip in TIPS" :key="tip.action">
          <span class="tip-action">{{ tip.action }}</span
          >{{ tip.text }}
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* 组件在文档正文里，要盖过默认主题给 p、ul、a、pre 的样式，所以都从 .panel 往下写 */
.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 14px;
  line-height: 22px;
  color: var(--vp-c-text-1);
}

.panel :is(p, ul, ol, pre) {
  margin: 0;
  padding: 0;
  list-style: none;
}

.panel li {
  margin: 0;
}

.head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
}

.where,
.path,
.hint {
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-2);
}

.path {
  margin-top: -10px !important;
  font-family: var(--vp-font-family-mono);
}

.close {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  margin: -4px -4px 0 0;
  border-radius: 3px;
  color: var(--vp-c-text-2);
  place-items: center;
}

.close:hover {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-1);
}

.title {
  font-size: 19px;
  font-weight: 650;
  line-height: 26px;
  overflow-wrap: anywhere;
}

.title-icon {
  display: inline-block;
  margin-right: 9px;
  vertical-align: -3px;
}

.title.mono {
  font-family: var(--vp-font-family-mono);
  font-size: 18px;
  letter-spacing: -0.02em;
}

.body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--vp-c-divider);
}

.group-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
}

.panel .code {
  overflow-x: auto;
  padding: 10px 12px;
  border-radius: 3px;
  background: var(--vp-c-bg-soft);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 19px;
}

.panel .code code {
  padding: 0;
  background: none;
  font-size: inherit;
  color: var(--vp-c-text-1);
}

.code-block {
  border-radius: 3px;
  background: var(--vp-c-bg-soft);
}

.code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px 0 12px;
  font-size: 12px;
  color: var(--vp-c-text-2);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.tags li {
  padding: 1px 7px;
  border-radius: 3px;
  background: var(--vp-c-default-soft);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 19px;
}

.tags li:has(button) {
  padding: 0;
}

.tags button {
  padding: 1px 7px;
  border-radius: 3px;
}

.tags button:hover {
  background: var(--map-selected);
}

.relations {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.relations button {
  display: flex;
  flex-direction: column;
  width: calc(100% + 16px);
  margin: 0 -8px;
  padding: 6px 8px;
  border-radius: 3px;
  text-align: left;
}

.relations button:hover {
  background: var(--map-selected);
}

.relation-name {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}

.tour-name {
  font-weight: 600;
}

.relation-note {
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-2);
}

.links {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.legend {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  font-size: 13px;
}

.legend li {
  display: flex;
  gap: 8px;
  align-items: center;
}

.swatch {
  flex: none;
  width: 20px;
  height: 13px;
  border: 1px solid var(--map-line);
  border-radius: 2px;
  background: var(--map-card);
}

.swatch.file {
  border-top-right-radius: 7px;
}

.swatch.package {
  border-left: 3px solid var(--vp-c-text-1);
}

.swatch.command {
  background: var(--map-command);
}

.swatch.gate {
  border-radius: 999px;
}

.swatch.external {
  border-style: dashed;
  border-color: var(--vp-c-text-3);
}

.steps {
  display: flex;
  gap: 8px;
}

.steps button {
  flex: 1;
  border-radius: 3px;
  font-weight: 600;
  line-height: 36px;
}

.plain {
  border: 1px solid var(--vp-c-border);
}

.plain:disabled {
  color: var(--vp-c-text-3);
  cursor: not-allowed;
}

.primary {
  border: 1px solid var(--vp-button-brand-border);
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.wide {
  border-radius: 3px;
  font-weight: 600;
  line-height: 36px;
}

.primary:hover {
  border-color: var(--vp-button-brand-hover-border);
  background: var(--vp-button-brand-hover-bg);
}

/* 路线上的每一站，竖线串起来 */
.track li {
  position: relative;
  padding-left: 18px;
}

.track li::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 4px;
  width: 1px;
  background: var(--vp-c-border);
  content: '';
}

.track li:first-child::before {
  top: 50%;
}

.track li:last-child::before {
  bottom: 50%;
}

.track button {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 26px;
  color: var(--vp-c-text-2);
}

.track button::before {
  position: absolute;
  top: 9px;
  left: 0;
  width: 9px;
  height: 9px;
  border: 1px solid var(--vp-c-text-3);
  border-radius: 50%;
  background: var(--vp-c-bg);
  content: '';
}

.track button:hover,
.track .current {
  color: var(--vp-c-text-1);
}

.track .current {
  font-weight: 600;
}

.track .done::before,
.track .current::before {
  border-color: var(--map-accent);
  background: var(--map-accent);
}

.panel button:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: 1px;
}

.panel a {
  text-decoration: underline;
  text-decoration-color: var(--vp-c-text-3);
  text-underline-offset: 3px;
}

.panel a:hover {
  text-decoration-color: var(--map-accent);
}

.panel a:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: 2px;
}

.tips {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-2);
}

.tip-action {
  margin-right: 8px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

/* 手机上是大纲，说明一直排在下面，也没有画布可以操作 */
@media (max-width: 767px) {
  .guide-close,
  .desktop-only {
    display: none;
  }
}
</style>
