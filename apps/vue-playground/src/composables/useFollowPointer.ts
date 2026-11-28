import type { Ref } from 'vue'

import { ref, onMounted, onBeforeUnmount } from 'vue'

import type { FrameData } from '@ruleo/frame'

import { frame, cancelFrame } from '@ruleo/frame'

interface Point {
  x: number
  y: number
}

/** 每秒剩下的距离比例：越小跟得越紧 */
const REMAINING_PER_SECOND = 0.001

/**
 * 点跟着指针移动。每帧分三步：读区域的位置（frame.read）→ 算缓动（frame.update）→ 写 transform（frame.render），
 * 页面上其他用 @ruleo/frame 的动画也是这样，所有的读都排在写前面
 */
export function useFollowPointer(
  area: Readonly<Ref<HTMLElement | null>>,
  dot: Readonly<Ref<HTMLElement | null>>,
) {
  /** 执行过的帧数，页面上显示，看循环是否还在跑 */
  const frames = ref(0)
  /** 指针在区域里移动过之前没有目标，点停在原处 */
  let pointer: Point | undefined
  let origin: Point = { x: 0, y: 0 }
  let position: Point = { x: 0, y: 0 }

  function onMove(event: PointerEvent): void {
    pointer = { x: event.clientX, y: event.clientY }
  }

  function read(): void {
    const rect = area.value?.getBoundingClientRect()
    if (rect) origin = { x: rect.left, y: rect.top }
  }

  function update({ delta }: FrameData): void {
    frames.value++
    if (!pointer) return
    // 按两帧间隔算缓动的比例，帧率不同时速度一样
    const progress = 1 - REMAINING_PER_SECOND ** (delta / 1000)
    const target = { x: pointer.x - origin.x, y: pointer.y - origin.y }
    position = {
      x: position.x + (target.x - position.x) * progress,
      y: position.y + (target.y - position.y) * progress,
    }
  }

  function render(): void {
    if (dot.value) dot.value.style.transform = `translate(${position.x}px, ${position.y}px)`
  }

  onMounted(() => {
    area.value?.addEventListener('pointermove', onMove)
    frame.read(read, true)
    frame.update(update, true)
    frame.render(render, true)
  })
  onBeforeUnmount(() => {
    area.value?.removeEventListener('pointermove', onMove)
    cancelFrame(read)
    cancelFrame(update)
    cancelFrame(render)
  })

  return { frames }
}
