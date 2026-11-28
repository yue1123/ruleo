<script setup lang="ts">
/**
 * 读写分开的原理动画：三个组件 A、B、C 每帧都「读宽度 → 算新宽度 → 写样式」，同样的 9 件事，只是执行的顺序不同。
 * - 各自调 requestAnimationFrame：按行执行（A 读算写、B 读算写……），B、C 每次读之前浏览器都要重新计算布局
 * - @ruleo/frame：按列执行（所有的读、所有的算、所有的写），只在帧末计算一次布局
 *
 * 自动循环播放，没有交互。服务端渲染、用户要求减弱动态效果、或者不在视口里时，显示播放完的样子。
 */

import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

type Row = 0 | 1 | 2
type Column = 0 | 1 | 2

/** 一件事：某个组件执行某一步，或者浏览器计算一次布局（before 是在哪一行读之前，end 是帧末） */
type Action = { row: Row; column: Column } | { layout: Row | 'end' }

interface Panel {
  title: string
  code: string
  actions: Action[]
}

const ROWS = ['A', 'B', 'C'] as const
const COLUMNS = [
  { label: '读', kind: 'read' },
  { label: '算', kind: 'update' },
  { label: '写', kind: 'write' },
] as const

const cell = (row: Row, column: Column): Action => ({ row, column })

const PANELS: Panel[] = [
  {
    title: '各自调 requestAnimationFrame',
    code: '每个组件：读 → 算 → 写',
    actions: [
      cell(0, 0),
      cell(0, 1),
      cell(0, 2),
      { layout: 1 },
      cell(1, 0),
      cell(1, 1),
      cell(1, 2),
      { layout: 2 },
      cell(2, 0),
      cell(2, 1),
      cell(2, 2),
      { layout: 'end' },
    ],
  },
  {
    title: '@ruleo/frame',
    code: '所有的读 → 所有的算 → 所有的写',
    actions: [
      cell(0, 0),
      cell(1, 0),
      cell(2, 0),
      cell(0, 1),
      cell(1, 1),
      cell(2, 1),
      cell(0, 2),
      cell(1, 2),
      cell(2, 2),
      { layout: 'end' },
    ],
  },
]

/** 每一件事之间的间隔 */
const STEP_MS = 650
/** 两边都播放完之后停留几步再重来 */
const HOLD_STEPS = 5
const TOTAL = Math.max(...PANELS.map((panel) => panel.actions.length))

/** 已经发生了几件事；初始是全部发生完，服务端渲染和不播放动画时就是一张完整的图 */
const shown = ref(TOTAL)
const loop: { timer?: ReturnType<typeof setTimeout>; isRunning: boolean } = { isRunning: false }

const panels = computed(() =>
  PANELS.map((panel) => {
    const happened = panel.actions.slice(0, shown.value)
    const latest = happened.at(-1)
    /** 每个格子是第几个执行的（从 1 开始），还没执行的是 undefined */
    const order = new Map<string, number>()
    for (const action of happened) {
      if ('row' in action) order.set(`${action.row}-${action.column}`, order.size + 1)
    }
    const layouts = happened.filter((action) => 'layout' in action)
    return {
      ...panel,
      order,
      latest,
      layoutBefore: new Set(layouts.map((action) => action.layout)),
      layoutCount: layouts.length,
    }
  }),
)

function isLatest(latest: Action | undefined, row: Row, column: Column): boolean {
  return latest !== undefined && 'row' in latest && latest.row === row && latest.column === column
}

function isLatestLayout(latest: Action | undefined, where: Row | 'end'): boolean {
  return latest !== undefined && 'layout' in latest && latest.layout === where
}

function tick(): void {
  shown.value = shown.value >= TOTAL + HOLD_STEPS ? 0 : shown.value + 1
  loop.timer = setTimeout(tick, STEP_MS)
}

function start(): void {
  if (loop.isRunning) return
  loop.isRunning = true
  shown.value = 0
  loop.timer = setTimeout(tick, STEP_MS)
}

function stop(): void {
  loop.isRunning = false
  clearTimeout(loop.timer)
  shown.value = TOTAL
}

const root = ref<HTMLElement>()
const observer: { current?: IntersectionObserver } = {}

onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value) return
  // 只在看得见的时候播放，滚出视口就停下
  observer.current = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) start()
    else stop()
  })
  observer.current.observe(root.value)
})

onBeforeUnmount(() => {
  observer.current?.disconnect()
  stop()
})
</script>

<template>
  <figure ref="root" class="frame-order" aria-label="读写交替和读写分开时，一帧里的执行顺序">
    <div class="panels">
      <section v-for="panel in panels" :key="panel.title" class="panel">
        <header>
          <strong>{{ panel.title }}</strong>
          <span>{{ panel.code }}</span>
        </header>

        <div class="grid">
          <span />
          <span class="head layout-head">读之前</span>
          <span v-for="column in COLUMNS" :key="column.kind" class="head">{{ column.label }}</span>

          <template v-for="(name, row) in ROWS" :key="name">
            <span class="row-name">{{ name }}</span>
            <span
              class="layout-slot"
              :class="{
                hit: panel.layoutBefore.has(row as Row),
                latest: isLatestLayout(panel.latest, row as Row),
              }"
            >
              <template v-if="panel.layoutBefore.has(row as Row)">重算布局</template>
            </span>
            <span
              v-for="(column, columnIndex) in COLUMNS"
              :key="column.kind"
              class="cell"
              :class="[
                column.kind,
                {
                  done: panel.order.has(`${row}-${columnIndex}`),
                  latest: isLatest(panel.latest, row as Row, columnIndex as Column),
                },
              ]"
            >
              {{ panel.order.get(`${row}-${columnIndex}`) ?? '' }}
            </span>
          </template>
        </div>

        <div
          class="frame-end"
          :class="{
            hit: panel.layoutBefore.has('end'),
            latest: isLatestLayout(panel.latest, 'end'),
          }"
        >
          帧末：浏览器计算布局、绘制
        </div>

        <p class="count">
          这一帧计算布局
          <strong :class="{ bad: panel.layoutCount > 1 }">{{ panel.layoutCount }}</strong>
          次
        </p>
      </section>
    </div>

    <figcaption>
      每个组件每帧都读自己的宽度、算新宽度、写回样式，格子里的数字是执行的先后。 左边按行执行，B、C
      读之前布局已经被前一个组件写过期了，浏览器只好先重新计算；右边按列执行，读的时候还没有人写过，整帧只在最后计算一次。
    </figcaption>
  </figure>
</template>

<style scoped>
.frame-order {
  margin: 16px 0;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
}

.panels {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}

.panel {
  flex: 1 1 260px;
  min-width: 0;
}

header {
  display: flex;
  flex-direction: column;
  margin-bottom: 10px;
  font-size: 14px;
}

header span {
  color: var(--vp-c-text-2);
  font-size: 12px;
}

.grid {
  display: grid;
  grid-template-columns: 20px 64px repeat(3, minmax(36px, 1fr));
  gap: 6px;
  align-items: center;
}

.head {
  color: var(--vp-c-text-2);
  font-size: 12px;
  text-align: center;
}

.layout-head {
  font-size: 11px;
}

.row-name {
  font-weight: 700;
  text-align: center;
}

.cell,
.layout-slot,
.frame-end {
  border: 1px dashed var(--vp-c-divider);
  border-radius: 6px;
  text-align: center;
}

.cell {
  height: 36px;
  font-size: 15px;
  font-weight: 700;
  line-height: 34px;
}

.layout-slot {
  height: 36px;
  font-size: 11px;
  line-height: 34px;
  white-space: nowrap;
}

.cell.done {
  border-style: solid;
}

.cell.read.done {
  border-color: var(--vp-c-brand-2);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.cell.update.done {
  border-color: var(--vp-c-text-3);
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-2);
}

.cell.write.done {
  border-color: var(--vp-c-green-2);
  background: var(--vp-c-green-soft);
  color: var(--vp-c-green-1);
}

.layout-slot.hit,
.frame-end.hit {
  border-style: solid;
  border-color: var(--vp-c-danger-2);
  background: var(--vp-c-danger-soft);
  color: var(--vp-c-danger-1);
  font-weight: 600;
}

.frame-end {
  margin-top: 10px;
  padding: 6px;
  color: var(--vp-c-text-3);
  font-size: 12px;
}

.count {
  margin: 8px 0 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
}

.count .bad {
  color: var(--vp-c-danger-1);
}

figcaption {
  margin-top: 16px;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.7;
}

/* 刚发生的那一件事放大、加粗边框；用户要求减弱动态效果时不会播放，这里也不做过渡 */
.latest {
  outline: 2px solid currentcolor;
  outline-offset: 1px;
}

@media (prefers-reduced-motion: no-preference) {
  .cell,
  .layout-slot,
  .frame-end {
    transition:
      background-color 0.2s,
      border-color 0.2s,
      transform 0.2s;
  }

  .latest {
    transform: scale(1.08);
  }
}
</style>
