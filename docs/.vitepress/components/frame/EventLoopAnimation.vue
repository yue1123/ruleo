<script setup lang="ts">
/**
 * 一帧里的事件循环：任务 → 微任务 → rAF 回调 → 样式 → 布局 → 绘制。三个组件（A、B、C）各读一次宽度、写一次样式。
 * - 各自调 requestAnimationFrame：rAF 队列里是三个回调，每个都先读后写；B、C 读的时候布局已经被前一个写过期了，
 *   浏览器只好在回调里当场算一遍布局（强制同步布局）
 * - @ruleo/frame：rAF 队列里只有一个回调（frame 的循环），先执行所有的读，再执行所有的写，布局只在环上自己的位置算一次
 *
 * 每一步发生什么不是手写的：stepsOf 按回调的先后和「布局是否过期」推出来，规则和浏览器一样。
 * 自动循环播放，没有交互；服务端渲染、用户要求减弱动态效果、不在视口里时，显示这一帧结束时的样子。
 */

import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

type Mode = 'raf' | 'frame'
type StationId = 'task' | 'micro' | 'raf' | 'style' | 'layout' | 'paint'
type Component = 'A' | 'B' | 'C'

interface Callback {
  kind: 'read' | 'write'
  component: Component
}

type Step =
  | { kind: 'station'; station: StationId; runsLayout: boolean }
  | { kind: 'call'; callback: Callback }
  | { kind: 'forced'; component: Component }

const COMPONENTS: Component[] = ['A', 'B', 'C']

/** 环上的站，顺时针；角度从正右方开始、顺时针为正（SVG 的 y 朝下） */
const STATIONS: { id: StationId; label: string; angle: number }[] = [
  { id: 'task', label: '任务', angle: 180 },
  { id: 'micro', label: '微任务', angle: 240 },
  { id: 'raf', label: 'rAF 回调', angle: 300 },
  { id: 'style', label: '样式', angle: 360 },
  { id: 'layout', label: '布局', angle: 420 },
  { id: 'paint', label: '绘制', angle: 480 },
]
const ANGLE = Object.fromEntries(STATIONS.map((station) => [station.id, station.angle])) as Record<
  StationId,
  number
>

/** 这一帧 rAF 回调里依次执行的读写 */
function callbacksOf(mode: Mode): Callback[] {
  if (mode === 'raf') {
    return COMPONENTS.flatMap((component): Callback[] => [
      { kind: 'read', component },
      { kind: 'write', component },
    ])
  }
  return [
    ...COMPONENTS.map((component): Callback => ({ kind: 'read', component })),
    ...COMPONENTS.map((component): Callback => ({ kind: 'write', component })),
  ]
}

/** 一帧里依次发生的事：写让布局过期；过期时去读，浏览器先强制算一遍布局；到了「布局」这一站还过期就再算一次 */
function stepsOf(mode: Mode): Step[] {
  const steps: Step[] = [
    { kind: 'station', station: 'task', runsLayout: false },
    { kind: 'station', station: 'micro', runsLayout: false },
    { kind: 'station', station: 'raf', runsLayout: false },
  ]
  let isStale = false
  for (const callback of callbacksOf(mode)) {
    if (isStale && callback.kind === 'read') {
      steps.push({ kind: 'forced', component: callback.component })
      isStale = false
    }
    steps.push({ kind: 'call', callback })
    if (callback.kind === 'write') isStale = true
  }
  steps.push(
    { kind: 'station', station: 'style', runsLayout: false },
    { kind: 'station', station: 'layout', runsLayout: isStale },
    { kind: 'station', station: 'paint', runsLayout: false },
  )
  return steps
}

const PANELS: { mode: Mode; title: string; code: string }[] = [
  { mode: 'raf', title: '各自调 requestAnimationFrame', code: 'rAF 队列：三个回调，每个先读后写' },
  { mode: 'frame', title: '@ruleo/frame', code: 'rAF 队列：一个回调，先读完再写' },
]
const STEPS = Object.fromEntries(
  PANELS.map((panel) => [panel.mode, stepsOf(panel.mode)]),
) as Record<Mode, Step[]>
const TOTAL = Math.max(...Object.values(STEPS).map((steps) => steps.length))

// ---------- 画面的位置（viewBox 400 × 400） ----------

const RING = { x: 200, y: 116, r: 80 }
function pointAt(angle: number, radius = RING.r): { x: number; y: number } {
  return {
    x: RING.x + radius * Math.cos((angle * Math.PI) / 180),
    y: RING.y + radius * Math.sin((angle * Math.PI) / 180),
  }
}
const LAYOUT_PILL = pointAt(ANGLE.layout)

/** 顺时针方向的小箭头，画在相邻两站中间 */
const CHEVRONS = STATIONS.map((station) => {
  const angle = station.angle + 30
  const { x, y } = pointAt(angle)
  return { x, y, angle: angle + 90 }
})

const LANE_TOP = 236
/** 各自 rAF：三个回调各一个框；每个框里依次是「强制布局」的位置、读、写 */
const RAF_BOXES = COMPONENTS.map((component, index) => {
  const x = 12 + index * 128
  return {
    component,
    x,
    forced: { x: x + 10, y: LANE_TOP + 30 },
    read: { x: x + 10, y: LANE_TOP + 66 },
    write: { x: x + 10, y: LANE_TOP + 102 },
  }
})
const CHIP = { w: 100, h: 28 }
/** @ruleo/frame：一个框，read 一行、render 一行 */
const FRAME_ROWS = [
  { kind: 'read' as const, label: 'frame.read', y: LANE_TOP + 48 },
  { kind: 'write' as const, label: 'frame.render', y: LANE_TOP + 100 },
]
const FRAME_CHIP = { w: 76, h: 28, x0: 116, gap: 90 }

/** 强制布局的连线：从回调里的红色方块连到环上的「布局」 */
function forcedPath(component: Component): string {
  const box = RAF_BOXES.find((item) => item.component === component)
  if (!box) return ''
  // 从方块靠近「布局」的那一端出发，避开框顶居中的标题
  const isLeftOfPill = box.forced.x + CHIP.w / 2 < LAYOUT_PILL.x
  const from = { x: isLeftOfPill ? box.forced.x + CHIP.w - 12 : box.forced.x + 12, y: box.forced.y }
  const to = { x: LAYOUT_PILL.x + (from.x > LAYOUT_PILL.x ? 14 : 0), y: LAYOUT_PILL.y + 13 }
  return `M${from.x} ${from.y} C${from.x} ${from.y - 26} ${to.x} ${to.y + 24} ${to.x} ${to.y}`
}

// ---------- 播放 ----------

/** 每一步之间的间隔，和两边都播放完之后停留的步数 */
const STEP_MS = 700
const HOLD_STEPS = 5

/** 已经发生了几步；初始是全部发生完：服务端渲染和不播放时就是这一帧结束时的完整画面 */
const shown = ref(TOTAL)
/** 从头开始的那一步，光标直接跳回「任务」，不转回去 */
const isJumping = ref(false)

const panels = computed(() =>
  PANELS.map((panel) => {
    const steps = STEPS[panel.mode]
    const done = steps.slice(0, shown.value)
    const latest = done.at(-1)
    const stations = done.filter((step) => step.kind === 'station')
    const station = stations.at(-1)?.station ?? 'task'
    const calls = new Set(
      done.flatMap((step) =>
        step.kind === 'call' ? `${step.callback.kind}-${step.callback.component}` : [],
      ),
    )
    const forced = new Set(done.flatMap((step) => (step.kind === 'forced' ? step.component : [])))
    const layoutRuns =
      forced.size + stations.filter((step) => step.kind === 'station' && step.runsLayout).length
    const isLayoutNow =
      latest?.kind === 'forced' ||
      (latest?.kind === 'station' && latest.station === 'layout' && latest.runsLayout)
    return {
      ...panel,
      station,
      cursor: ANGLE[station],
      calls,
      forced,
      layoutRuns,
      isLayoutNow,
      latestCall:
        latest?.kind === 'call' ? `${latest.callback.kind}-${latest.callback.component}` : '',
      latestForced: latest?.kind === 'forced' ? latest.component : '',
      isFinished: shown.value >= steps.length,
    }
  }),
)

const loop: { timer?: ReturnType<typeof setTimeout>; isRunning: boolean } = { isRunning: false }

function tick(): void {
  const isRestart = shown.value >= TOTAL + HOLD_STEPS
  isJumping.value = isRestart
  shown.value = isRestart ? 0 : shown.value + 1
  loop.timer = setTimeout(tick, STEP_MS)
}

function start(): void {
  if (loop.isRunning) return
  loop.isRunning = true
  isJumping.value = true
  shown.value = 0
  loop.timer = setTimeout(tick, STEP_MS)
}

function stop(): void {
  loop.isRunning = false
  clearTimeout(loop.timer)
  isJumping.value = true
  shown.value = TOTAL
}

const root = ref<HTMLElement>()
const observer: { current?: IntersectionObserver } = {}

onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value) return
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
  <figure ref="root" class="event-loop">
    <div class="panels">
      <section v-for="panel in panels" :key="panel.mode" class="panel">
        <header>
          <strong>{{ panel.title }}</strong>
          <span>{{ panel.code }}</span>
        </header>
        <svg
          viewBox="0 0 400 400"
          role="img"
          :aria-label="`${panel.title}：这一帧计算布局 ${panel.layoutRuns} 次`"
        >
          <defs>
            <marker
              :id="`arrow-${panel.mode}`"
              viewBox="0 0 10 10"
              refX="5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0 0 L10 5 L0 10 z" class="arrow-head" />
            </marker>
          </defs>

          <!-- 事件循环的环 -->
          <circle :cx="RING.x" :cy="RING.y" :r="RING.r" class="ring" />
          <path
            v-for="(chevron, index) in CHEVRONS"
            :key="index"
            class="chevron"
            d="M-4 -4 L0 0 L-4 4"
            :transform="`translate(${chevron.x} ${chevron.y}) rotate(${chevron.angle})`"
          />
          <g
            class="cursor"
            :class="{ jumping: isJumping }"
            :style="{
              transform: `rotate(${panel.cursor}deg)`,
              transformOrigin: `${RING.x}px ${RING.y}px`,
            }"
          >
            <circle :cx="RING.x + RING.r" :cy="RING.y" r="7" />
          </g>
          <g
            v-for="station in STATIONS"
            :key="station.id"
            class="station"
            :class="{
              current: panel.station === station.id,
              layout: station.id === 'layout' && panel.isLayoutNow,
            }"
          >
            <rect
              class="pill-base"
              :x="pointAt(station.angle).x - 34"
              :y="pointAt(station.angle).y - 13"
              width="68"
              height="26"
              rx="13"
            />
            <rect
              class="pill"
              :x="pointAt(station.angle).x - 34"
              :y="pointAt(station.angle).y - 13"
              width="68"
              height="26"
              rx="13"
            />
            <text :x="pointAt(station.angle).x" :y="pointAt(station.angle).y + 4.5">
              {{ station.label }}
            </text>
          </g>
          <text :x="RING.x" :y="RING.y - 8" class="count-label">这一帧计算布局</text>
          <text :x="RING.x" :y="RING.y + 26" class="count" :class="{ bad: panel.layoutRuns > 1 }">
            {{ panel.layoutRuns }} 次
          </text>

          <!-- rAF 队列：这一帧要执行的回调 -->
          <template v-if="panel.mode === 'raf'">
            <g v-for="box in RAF_BOXES" :key="box.component">
              <rect :x="box.x" :y="LANE_TOP" width="120" height="146" rx="8" class="box" />
              <text :x="box.x + 60" :y="LANE_TOP + 19" class="box-title">
                {{ box.component }} 的回调
              </text>
              <rect
                :x="box.forced.x"
                :y="box.forced.y"
                :width="CHIP.w"
                :height="CHIP.h"
                rx="6"
                class="chip slot"
                :class="{
                  forced: panel.forced.has(box.component),
                  latest: panel.latestForced === box.component,
                }"
              />
              <text
                v-if="panel.forced.has(box.component)"
                :x="box.forced.x + CHIP.w / 2"
                :y="box.forced.y + 18.5"
                class="chip-text forced-text"
              >
                强制算布局
              </text>
              <template v-for="kind in ['read', 'write'] as const" :key="kind">
                <rect
                  :x="box[kind].x"
                  :y="box[kind].y"
                  :width="CHIP.w"
                  :height="CHIP.h"
                  rx="6"
                  class="chip"
                  :class="[
                    kind,
                    {
                      done: panel.calls.has(`${kind}-${box.component}`),
                      latest: panel.latestCall === `${kind}-${box.component}`,
                    },
                  ]"
                />
                <text :x="box[kind].x + CHIP.w / 2" :y="box[kind].y + 18.5" class="chip-text">
                  {{ kind === 'read' ? '读宽度' : '写样式' }}
                </text>
              </template>
            </g>
            <path
              v-for="component in ['B', 'C'] as const"
              v-show="panel.forced.has(component)"
              :key="component"
              :d="forcedPath(component)"
              class="forced-link"
              :class="{ latest: panel.latestForced === component }"
              :marker-end="`url(#arrow-${panel.mode})`"
            />
          </template>
          <template v-else>
            <rect x="12" :y="LANE_TOP" width="376" height="146" rx="8" class="box" />
            <text x="200" :y="LANE_TOP + 19" class="box-title">frame 的循环（一个 rAF 回调）</text>
            <g v-for="row in FRAME_ROWS" :key="row.kind">
              <text x="24" :y="row.y + 18.5" class="row-label">{{ row.label }}</text>
              <template v-for="(component, index) in COMPONENTS" :key="component">
                <rect
                  :x="FRAME_CHIP.x0 + index * FRAME_CHIP.gap"
                  :y="row.y"
                  :width="FRAME_CHIP.w"
                  :height="FRAME_CHIP.h"
                  rx="6"
                  class="chip"
                  :class="[
                    row.kind,
                    {
                      done: panel.calls.has(`${row.kind}-${component}`),
                      latest: panel.latestCall === `${row.kind}-${component}`,
                    },
                  ]"
                />
                <text
                  :x="FRAME_CHIP.x0 + index * FRAME_CHIP.gap + FRAME_CHIP.w / 2"
                  :y="row.y + 18.5"
                  class="chip-text"
                >
                  {{ component }} {{ row.kind === 'read' ? '读' : '写' }}
                </text>
              </template>
            </g>
          </template>
        </svg>
      </section>
    </div>
    <figcaption>
      环是浏览器的一帧：执行任务和微任务，执行 rAF
      回调，然后计算样式、布局，最后绘制。环下面是这一帧 rAF 队列里的回调。 各自调
      requestAnimationFrame 时，每个组件一个回调，先读后写：B、C
      读的时候布局已经被前一个组件写过期了，浏览器只好在回调里当场算一遍（红色），加上环上的那一次共
      3 次。用 @ruleo/frame 时只有 frame 的一个回调，所有的读都在写之前，布局只在环上算 1 次。
    </figcaption>
  </figure>
</template>

<style scoped>
.event-loop {
  margin: 16px 0;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
}

.panels {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 24px;
}

header {
  display: flex;
  flex-direction: column;
  margin-bottom: 8px;
  font-size: 14px;
}

header span {
  color: var(--vp-c-text-2);
  font-size: 12px;
}

svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

text {
  fill: var(--vp-c-text-1);
  font-size: 13px;
  text-anchor: middle;
}

.ring {
  fill: none;
  stroke: var(--vp-c-divider);
  stroke-width: 2;
}

.chevron {
  fill: none;
  stroke: var(--vp-c-text-3);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.cursor circle {
  fill: var(--vp-c-brand-1);
}

/* 底下垫一层不透明的底色：高亮时的填充是半透明的，停在站上的光标不能透出来 */
.station .pill-base {
  fill: var(--vp-c-bg);
}

.station .pill {
  fill: var(--vp-c-bg);
  stroke: var(--vp-c-divider);
  stroke-width: 1.2;
}

.station text {
  fill: var(--vp-c-text-2);
  font-size: 12px;
}

.station.current .pill {
  fill: var(--vp-c-brand-soft);
  stroke: var(--vp-c-brand-1);
}

.station.current text {
  fill: var(--vp-c-brand-1);
  font-weight: 600;
}

.station.layout .pill {
  fill: var(--vp-c-danger-soft);
  stroke: var(--vp-c-danger-1);
  stroke-width: 2;
}

.station.layout text {
  fill: var(--vp-c-danger-1);
  font-weight: 700;
}

.count-label {
  fill: var(--vp-c-text-2);
  font-size: 11px;
}

.count {
  font-size: 26px;
  font-weight: 700;
}

.count.bad {
  fill: var(--vp-c-danger-1);
}

.box {
  fill: var(--vp-c-bg);
  stroke: var(--vp-c-divider);
}

.box-title,
.row-label {
  fill: var(--vp-c-text-2);
  font-size: 11px;
}

.row-label {
  font-family: var(--vp-font-family-mono);
  text-anchor: start;
}

.chip {
  fill: transparent;
  stroke: var(--vp-c-divider);
  stroke-dasharray: 3 3;
}

.chip.done {
  stroke-dasharray: none;
}

.chip.read.done {
  fill: var(--vp-c-brand-soft);
  stroke: var(--vp-c-brand-2);
}

.chip.write.done {
  fill: var(--vp-c-green-soft);
  stroke: var(--vp-c-green-2);
}

.chip.forced {
  fill: var(--vp-c-danger-soft);
  stroke: var(--vp-c-danger-1);
  stroke-dasharray: none;
}

.chip.latest {
  stroke-width: 2.4;
}

.chip-text {
  fill: var(--vp-c-text-2);
  font-size: 12px;
}

.forced-text {
  fill: var(--vp-c-danger-1);
  font-weight: 700;
}

.forced-link {
  fill: none;
  stroke: var(--vp-c-danger-1);
  stroke-width: 1.4;
  stroke-dasharray: 4 3;
  opacity: 0.55;
}

.forced-link.latest {
  stroke-width: 2;
  opacity: 1;
}

.arrow-head {
  fill: var(--vp-c-danger-1);
}

figcaption {
  margin-top: 12px;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.7;
}

/* 光标沿着环转到下一站；从头开始时直接跳回，不转回去。用户要求减弱动态效果时不会播放，也不做过渡 */
@media (prefers-reduced-motion: no-preference) {
  .cursor:not(.jumping) {
    transition: transform 0.45s ease-in-out;
  }

  .station .pill,
  .chip {
    transition:
      fill 0.2s,
      stroke 0.2s;
  }
}
</style>
