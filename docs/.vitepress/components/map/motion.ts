/* eslint-disable no-restricted-globals -- 只算节点的位置交给 Vue 更新，不直接读写 DOM，不需要 @ruleo/frame 的读写分步；0.28 秒后自己停下 */

/** 展开、收起、恢复布局时，节点从原来的位置移到新位置；还有鼠标悬停 */

import type { Ref } from 'vue'

import { ref, watch, shallowRef, onBeforeUnmount } from 'vue'

import type { Box } from './sizes'
import type { PlacedItem } from './layout'

import { centerX, centerY } from './layout'

type Placed = ReadonlyMap<string, PlacedItem>
type Boxes = ReadonlyMap<string, Box>

/** 和 MapViewport.vue 里画布的过渡一致：两边同时动，被点的节点在屏幕上才会停在原地 */
const DURATION = 280
const easeOut = (time: number): number => 1 - (1 - time) ** 3

function isSameBox(a: Box | undefined, b: Box): boolean {
  return a?.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

/** 没动的沿用原来的对象：拖一个节点时，别的节点不用重新渲染 */
function boxesOf(placed: Placed, current?: Boxes): Boxes {
  return new Map(
    Array.from(placed, ([id, { box }]) => {
      const known = current?.get(id)
      return [id, known && isSameBox(known, box) ? known : box]
    }),
  )
}

function isSettled(placed: Placed, current: Boxes): boolean {
  return (
    placed.size === current.size &&
    [...placed].every(([id, { box }]) => isSameBox(current.get(id), box))
  )
}

/** 动画的起点：原来就在的从原处出发，刚展开的从上级的位置长出来 */
function startBoxes(target: Placed, current: Boxes): Boxes {
  const start = new Map<string, Box>()
  for (const [id, { box, ancestors }] of target) {
    const known = current.get(id)
    const parent = start.get(ancestors.at(-1) ?? '')
    if (known) {
      start.set(id, { ...box, left: known.left, top: known.top })
    } else if (parent) {
      start.set(id, {
        ...box,
        left: centerX(parent) - box.width / 2,
        top: centerY(parent) - box.height / 2,
      })
    } else {
      start.set(id, box)
    }
  }
  return start
}

function mix(start: Boxes, target: Placed, progress: number): Boxes {
  return new Map(
    Array.from(target, ([id, { box }]) => {
      const from = start.get(id) ?? box
      return [
        id,
        {
          ...box,
          left: from.left + (box.left - from.left) * progress,
          top: from.top + (box.top - from.top) * progress,
        },
      ]
    }),
  )
}

/** 画面上每个节点此刻的位置。isInstant 为 true 时直接到位：拖动要跟手 */
export function useAnimatedBoxes(target: Ref<Placed>, isInstant: () => boolean): Ref<Boxes> {
  const boxes = shallowRef(boxesOf(target.value))
  let frame = 0

  watch(target, (placed) => {
    cancelAnimationFrame(frame)
    // 只是选中了别的节点，没有东西要移动
    if (isSettled(placed, boxes.value)) return
    if (isInstant() || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      boxes.value = boxesOf(placed, boxes.value)
      return
    }
    const start = startBoxes(placed, boxes.value)
    const startTime = performance.now()
    const step = (now: number): void => {
      const progress = Math.min(Math.max((now - startTime) / DURATION, 0), 1)
      boxes.value = mix(start, placed, easeOut(progress))
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    step(startTime)
  })
  onBeforeUnmount(() => {
    if (frame) cancelAnimationFrame(frame)
  })
  return boxes
}

interface HoverState {
  hoveredId: Ref<string>
  hover: (id: string) => void
}

/** 从一个节点移到另一个时会经过空隙：离开后稍等一下再恢复，免得整张图闪 */
export function useHover(): HoverState {
  const hoveredId = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined

  function hover(id: string): void {
    clearTimeout(timer)
    if (id) {
      hoveredId.value = id
      return
    }
    timer = setTimeout(() => {
      hoveredId.value = ''
    }, 120)
  }

  onBeforeUnmount(() => clearTimeout(timer))
  return { hoveredId, hover }
}
