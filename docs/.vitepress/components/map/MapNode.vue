<script setup lang="ts">
import { computed } from 'vue'
import IconChevron from '~icons/tabler/chevron-right'

import type { Box } from './sizes'
import type { TreeEntry } from './layout'

import { isMono } from './sizes'
import { canToggle } from './layout'
import NodeIcon from './NodeIcon.vue'
import StationNumber from './StationNumber.vue'

const props = defineProps<{
  /** 图上的哪一项 */
  entry: TreeEntry
  /** 下级展开着 */
  open: boolean
  /** 画面上此刻的位置 */
  box: Box
  /** 正在查看详情 */
  selected: boolean
  /** 和当前关注的内容无关，淡下去 */
  dimmed: boolean
  /** 和当前关注的内容直接相关，描边标出来 */
  lit: boolean
  /** 正在走的路线上，它是第几站 */
  order?: number
}>()

const emits = defineEmits<{ press: []; toggle: [] }>()

const item = computed(() => props.entry.item)
const hasToggle = computed(() => canToggle(item.value))
const isDetail = computed(() => item.value.node !== undefined)
/** 分支和分组没有详情，点它就是展开收起 */
const isGroup = computed(() => !isDetail.value && hasToggle.value)

function press(): void {
  if (isGroup.value) emits('toggle')
  else emits('press')
}

const style = computed(() => {
  const { left, top, width, height } = props.box
  return {
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate(${left}px, ${top}px)`,
    '--depth': props.entry.depth,
    '--row': props.entry.rowDepth ?? 0,
  }
})
</script>

<template>
  <li
    class="item"
    :class="[item.shape, entry.side, { selected, dimmed, lit, mono: isMono(item.shape) }]"
    :style="style"
    :data-item="item.id"
  >
    <span v-if="item.shape === 'heading'" class="heading-text">{{ item.label }}</span>
    <button
      v-else
      type="button"
      class="card"
      :class="{ 'with-icon': item.icon }"
      :aria-pressed="isDetail ? selected : undefined"
      :aria-expanded="isGroup ? open : undefined"
      @click="press"
    >
      <NodeIcon v-if="item.icon" class="icon" :name="item.icon" />
      <span class="name">{{ item.label }}</span>
      <span v-if="item.caption" class="caption">{{ item.caption }}</span>
    </button>
    <!-- 分组整个就是展开按钮，圆圈只给鼠标用，不让键盘停两次 -->
    <button
      v-if="hasToggle"
      type="button"
      class="toggle"
      :aria-expanded="open"
      :aria-label="`${open ? '收起' : '展开'} ${item.label}`"
      :aria-hidden="isDetail ? undefined : true"
      :tabindex="isDetail ? undefined : -1"
      @click="emits('toggle')"
    >
      <IconChevron v-if="item.shape === 'row'" aria-hidden="true" />
      <template v-else>{{ open ? '−' : item.children.length }}</template>
    </button>
    <StationNumber v-if="order" class="order" :value="order" />
  </li>
</template>

<style scoped>
/* 字号、内边距和高度与 sizes.ts 的 SIZES 一致，改一处要改两处 */
.item {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 0;
  margin: 0;
  color: var(--vp-c-text-1);
}

/* 展开时下级从上级后面长出来 */
.fact {
  z-index: 1;
}

.group {
  z-index: 3;
}

.branch {
  z-index: 4;
}

.root {
  z-index: 5;
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0 12px;
  border: 1px solid var(--map-line);
  border-radius: 4px;
  background: var(--map-card);
  text-align: left;
  white-space: nowrap;
  cursor: grab;
  transition:
    border-color 0.18s,
    background-color 0.18s;
}

/* 淡下去时盖住整个节点（连边框）的一层，和画布同色：看起来是整个变透明，后面经过的线又不会透出来 */
.card::before {
  position: absolute;
  z-index: 1;
  border-radius: inherit;
  background: var(--vp-c-bg);
  content: '';
  opacity: 0;
  transition: opacity 0.18s;
  pointer-events: none;
  inset: -1px;
}

.card:hover {
  border-color: var(--map-accent);
}

.card:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: 2px;
}

.name {
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
}

.mono .name {
  font-family: var(--vp-font-family-mono);
}

/* 图标在左边，占名字和说明两行的高度 */
.with-icon {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  column-gap: 9px;
  align-content: center;
  align-items: center;
}

/* 左半边的圆圈骑在这一侧，图标让开一点 */
.left .with-icon {
  padding-left: 17px;
}

.icon {
  grid-row: 1 / span 2;
}

.caption {
  font-size: 12px;
  line-height: 17px;
  color: var(--vp-c-text-2);
}

.root .card {
  align-items: center;
  border: none;
  border-radius: 14px;
  background: var(--vp-c-text-1);
  color: var(--vp-c-bg);
}

.root .name {
  font-size: 24px;
  font-weight: 700;
  line-height: 32px;
}

.root .caption {
  font-size: 13px;
  line-height: 18px;
  color: inherit;
}

.branch .card {
  align-items: center;
  border: none;
  border-radius: 12px;
  background: var(--branch);
  color: var(--map-on-branch);
}

.branch .name {
  font-size: 16px;
  font-weight: 650;
  line-height: 22px;
}

.branch .caption {
  color: inherit;
}

.group .card {
  border-color: color-mix(in srgb, var(--branch) 45%, var(--vp-c-bg));
  border-radius: 10px;
  background: color-mix(in srgb, var(--branch) 11%, var(--vp-c-bg));
}

/* 文件：右上角折一个角 */
.file .card::after {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 9px;
  height: 9px;
  border-bottom: 1px solid var(--map-line);
  border-left: 1px solid var(--map-line);
  background: linear-gradient(to top right, var(--map-card) 50%, var(--vp-c-bg) 50%);
  content: '';
}

/* 包：左边一条粗边，像书脊 */
.package .card {
  border-left: 3px solid var(--vp-c-text-1);
}

/* 粗边也要盖住 */
.package .card::before {
  left: -3px;
}

/* 左半边镜像过来，粗边始终朝着中心，不和展开的圆圈挤在一起 */
.package.left .card {
  border-right: 3px solid var(--vp-c-text-1);
  border-left: 1px solid var(--map-line);
}

.package.left .card::before {
  right: -3px;
  left: -1px;
}

.package.left.lit .card {
  border-left-color: var(--map-accent);
}

/* 命令：名字前面带提示符 */
.command .card {
  background: var(--map-command);
}

.command .name::before {
  margin-right: 6px;
  color: var(--map-accent);
  content: '$';
}

/* 关卡：两头圆，表示要经过的一站 */
.gate .card {
  align-items: center;
  border-radius: 999px;
}

/* 仓库外面的东西：虚线框 */
.external .card {
  border-style: dashed;
  border-color: var(--vp-c-text-3);
}

.fact .card {
  padding: 0 8px;
  border-color: transparent;
  border-radius: 4px;
  background: color-mix(in srgb, var(--branch) 11%, var(--vp-c-bg));
}

.fact .name {
  font-size: 12px;
  font-weight: 400;
}

/* ---- 文件树：底板是 RepositoryMap.vue 画的 ---- */

.heading-text {
  font-size: 13px;
  font-weight: 650;
  line-height: 22px;
  white-space: nowrap;
}

.project .card,
.row .card {
  border: none;
  border-radius: 0;
  background: none;
}

.project .card {
  column-gap: 10px;
  padding: 0 14px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.project .name {
  font-size: 16px;
}

/* 名字和说明排在一行，按层缩进；最前面留出展开的箭头 */
.row .card {
  display: flex;
  flex-direction: row;
  gap: 8px;
  align-items: center;
  justify-content: flex-start;
  padding: 0 14px 0 calc((var(--row) - 1) * 16px + 28px);
}

.row .icon {
  flex: none;
  width: 16px;
  height: 16px;
}

.row .name {
  font-weight: 500;
}

.row .caption {
  margin-left: 6px;
}

.row .card:hover {
  background: var(--vp-c-default-soft);
}

.row.lit .name {
  font-weight: 700;
}

.row.lit .card {
  box-shadow: inset 0 0 0 1px var(--map-accent);
}

/* 底板就在后面，没有线从行后面经过，直接变透明 */
.row .card::before,
.project .card::before {
  display: none;
}

.row .card,
.project .card {
  transition: opacity 0.18s;
}

:is(.row, .project).dimmed .card {
  opacity: 0.28;
}

/* 展开收起：骑在外侧的边上，收起时写着里面有几项 */
.toggle {
  position: absolute;
  z-index: 1;
  top: calc(50% - 10px);
  right: -11px;
  width: 20px;
  height: 20px;
  border: 1.5px solid var(--branch);
  border-radius: 50%;
  background: var(--vp-c-bg);
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 17px;
  text-align: center;
  color: var(--vp-c-text-1);
  cursor: pointer;
}

/* 圆圈小，可以点的范围放大一圈 */
.toggle::after {
  position: absolute;
  content: '';
  inset: -7px;
}

.left .toggle {
  right: auto;
  left: -11px;
}

.toggle:hover {
  background: var(--branch);
  color: var(--map-on-branch);
}

.toggle:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: 2px;
}

/* 文件树里是行首的箭头 */
.row .toggle {
  right: auto;
  left: calc((var(--row) - 1) * 16px + 6px);
  display: grid;
  border: none;
  background: none;
  color: var(--vp-c-text-2);
  place-items: center;
}

.row .toggle::after {
  inset: -3px;
}

.row .toggle:hover {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-1);
}

.row .toggle svg {
  width: 14px;
  height: 14px;
  transition: transform 0.18s;
}

.row .toggle[aria-expanded='true'] svg {
  transform: rotate(90deg);
}

/* 路线上的站号，挂在左上角 */
.order {
  position: absolute;
  top: -9px;
  left: -9px;
}

.lit .card {
  border-color: var(--map-accent);
}

.selected .card {
  box-shadow:
    0 0 0 2px var(--vp-c-bg),
    0 0 0 4px var(--map-accent);
}

.selected:not(.root, .branch, .project) .card {
  border-color: var(--map-accent);
  background: var(--map-selected);
  box-shadow: 0 0 0 1px var(--map-accent);
}

.dimmed .card::before {
  opacity: 0.74;
}

.dimmed .toggle {
  border-color: color-mix(in srgb, var(--branch) 26%, var(--vp-c-bg));
  color: color-mix(in srgb, var(--vp-c-text-1) 32%, var(--vp-c-bg));
}

/* 窄屏：按层缩进的大纲，跟着页面滚动 */
@media (max-width: 767px) {
  .item {
    position: relative;
    width: auto !important;
    height: auto !important;
    margin: 6px 0 0 calc((var(--depth) - 1) * 18px);
    transform: none !important;
  }

  .root {
    margin-left: 0;
  }

  .branch {
    margin-top: 18px;
  }

  .card {
    min-height: 44px;
    padding: 6px 44px 6px 12px;
    white-space: normal;
    cursor: pointer;
  }

  .branch .card,
  .gate .card {
    align-items: flex-start;
  }

  .fact .card {
    min-height: 28px;
  }

  .heading {
    margin-top: 24px;
  }

  /* 文件树：行自己缩进，行与行之间不留空 */
  .row,
  .project {
    margin: 0;
  }

  /* 思维导图里的文件树跟着它的项目缩进 */
  .row {
    margin-left: calc((var(--depth) - var(--row)) * 18px);
  }

  .project .card {
    padding-left: 0;
  }

  .row .card {
    min-height: 36px;
    padding: 4px 0 4px calc((var(--row) - 1) * 16px + 26px);
  }

  .row .caption {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row .name {
    flex: none;
  }

  .toggle,
  .left .toggle {
    right: 12px;
    left: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card,
  .card::before {
    transition: none;
  }
}
</style>
