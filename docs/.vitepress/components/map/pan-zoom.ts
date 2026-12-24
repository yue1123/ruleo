/**
 * 拖动和缩放：记住画布的位移和比例，处理鼠标、触屏和滚轮。
 * 按下的地方是能单独拖的节点时，把移动量交给它，否则移动整个画布
 */

import type { Ref } from 'vue'

import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

import type { Bounds } from './layout'

/** 窄屏上画布换成普通的列表，不能拖动缩放。和组件样式里的断点一致 */
export const LIST_QUERY = '(max-width: 767px)'

const MIN_SCALE = 0.3
const MAX_SCALE = 2
const ZOOM_STEP = 1.25
/** 移动超过这么多像素才算拖动，否则是点击 */
const DRAG_THRESHOLD = 4
/** 拖到边上时，画布至少留这么多在画框里，不会整个拖没 */
const KEEP_VISIBLE = 120
/** 适应画框、移到某个节点时，四周留的空 */
const PADDING = 24
/** 为了看全相关的节点而自动缩小时，不小于这个比例，否则字看不清 */
const MIN_READABLE_SCALE = 0.6

interface Point {
  x: number
  y: number
}

/** 正被单独拖动的东西 */
export interface Grabbed {
  /** 移动量已经按缩放比例换算成画布的坐标 */
  move: (x: number, y: number) => void
  /** 松手，而且确实拖动过 */
  drop: () => void
}

interface PanZoomOptions {
  /** 画框里没有被工具栏、详情盖住的部分，相对画框左上角 */
  visible: () => Bounds
  bounds: () => Bounds
  /** 按下的地方是不是能单独拖的东西 */
  grab: (target: Element) => Grabbed | undefined
}

interface Transform extends Point {
  scale: number
}

interface PanZoom {
  transform: Ref<Transform>
  isDragging: Ref<boolean>
  /** 由按钮或选中触发的移动带过渡，拖动和滚轮要跟手，不带 */
  isAnimated: Ref<boolean>
  /** 动过没有：没动过时，窗口大小变化会重新摆到初始位置 */
  hasMoved: Ref<boolean>
  percent: Ref<number>
  canZoomIn: Ref<boolean>
  canZoomOut: Ref<boolean>
  zoomBy: (direction: 1 | -1) => void
  /** 已经摆到初始位置，可以显示了 */
  isReady: Ref<boolean>
  /** 缩放到正好看见这块范围，不写就是整张图 */
  fit: (area?: Bounds) => void
  /**
   * 把 area 移进画框里可见的部分，放不下时先缩小，再放不下就保证看得见 anchor；已经看得见时不动。
   * minScale 是最多缩到多小，不写时保证字看得清
   */
  reveal: (area: Bounds, anchor: Bounds, minScale?: number) => void
  /** 没动过画布时重新摆到初始位置：盖在上面的东西出现或收起后调用 */
  settle: () => void
  /** 画布上的东西挪动了这么多，反方向移动画布，让它在屏幕上不动 */
  hold: (x: number, y: number) => void
  onPointerDown: (event: PointerEvent) => void
  onPointerMove: (event: PointerEvent) => void
  onPointerUp: (event: PointerEvent) => void
  onClickCapture: (event: MouseEvent) => void
  onWheel: (event: WheelEvent) => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** 要移动多少才能让 [start, end] 落进 [min, max]；放不下时对齐开头 */
function shiftInto(start: number, end: number, min: number, max: number): number {
  if (start < min || end - start > max - min) return min - start
  return end > max ? max - end : 0
}

/** 正好放下这块范围的比例，不放大 */
function scaleFor(area: Bounds, width: number, height: number): number {
  const widthScale = (width - PADDING * 2) / (area.right - area.left)
  const heightScale = (height - PADDING * 2) / (area.bottom - area.top)
  return Math.min(widthScale, heightScale, 1)
}

export function usePanZoom(
  frame: Ref<HTMLElement | undefined>,
  { visible, bounds, grab }: PanZoomOptions,
): PanZoom {
  const transform = ref<Transform>({ x: 0, y: 0, scale: 1 })
  const isDragging = ref(false)
  const isAnimated = ref(false)
  const isReady = ref(false)
  /** 正按着的手指或鼠标 */
  const pointers = new Map<number, Point>()
  let start: Point = { x: 0, y: 0 }
  let grabbed: Grabbed | undefined
  /** 拖动结束时浏览器还会补一个 click，要吞掉 */
  let shouldIgnoreClick = false
  const hasMoved = ref(false)
  let observer: ResizeObserver | undefined

  const isList = (): boolean => matchMedia(LIST_QUERY).matches

  function moveTo(next: Transform): void {
    const { value: frameElement } = frame
    if (!frameElement) return
    const { scale } = next
    const { left, top, right, bottom } = bounds()
    const maxX = frameElement.clientWidth - KEEP_VISIBLE - left * scale
    const maxY = frameElement.clientHeight - KEEP_VISIBLE - top * scale
    transform.value = {
      scale,
      x: clamp(next.x, KEEP_VISIBLE - right * scale, maxX),
      y: clamp(next.y, KEEP_VISIBLE - bottom * scale, maxY),
    }
    isReady.value = true
  }

  /** 以画框里的一点为中心缩放：这一点下面的内容不动 */
  function zoomAt(point: Point, wanted: number): void {
    const { x, y, scale } = transform.value
    const next = clamp(wanted, MIN_SCALE, MAX_SCALE)
    const ratio = next / scale
    moveTo({
      scale: next,
      x: point.x - (point.x - x) * ratio,
      y: point.y - (point.y - y) * ratio,
    })
    hasMoved.value = true
  }

  function toFrame(point: Point): Point {
    const rect = frame.value?.getBoundingClientRect()
    return { x: point.x - (rect?.left ?? 0), y: point.y - (rect?.top ?? 0) }
  }

  function zoomBy(direction: 1 | -1): void {
    const { left, top, right, bottom } = visible()
    isAnimated.value = true
    zoomAt(
      { x: (left + right) / 2, y: (top + bottom) / 2 },
      transform.value.scale * ZOOM_STEP ** direction,
    )
  }

  /** 把范围放在看得见的部分正中间 */
  function center(area: Bounds, minScale: number): void {
    const { left, top, right, bottom } = visible()
    const scale = Math.max(scaleFor(area, right - left, bottom - top), minScale)
    moveTo({
      scale,
      x: (left + right - (area.left + area.right) * scale) / 2,
      y: (top + bottom - (area.top + area.bottom) * scale) / 2,
    })
  }

  /** 初始位置：看得见整张图；画框太小时宁可只看中间，也不缩得看不清 */
  function placeAtStart(): void {
    center(bounds(), MIN_READABLE_SCALE)
  }

  function settle(): void {
    if (hasMoved.value) moveTo(transform.value)
    else placeAtStart()
  }

  function fit(area: Bounds = bounds()): void {
    isAnimated.value = true
    hasMoved.value = true
    center(area, MIN_SCALE)
  }

  function reveal(area: Bounds, anchor: Bounds, minScale = MIN_READABLE_SCALE): void {
    if (isList()) return
    // 从带节点或路线的链接打开：先摆到初始位置，再从那里移过去
    if (!isReady.value) placeAtStart()
    const view = visible()
    const width = view.right - view.left
    const height = view.bottom - view.top
    const { scale: currentScale, ...position } = transform.value
    const smallest = Math.min(currentScale, minScale)
    const scale = Math.max(Math.min(scaleFor(area, width, height), currentScale), smallest)
    // 缩小时让 anchor 的中心留在原地
    const pivot = { x: (anchor.left + anchor.right) / 2, y: (anchor.top + anchor.bottom) / 2 }
    const next: Transform = {
      scale,
      x: position.x + pivot.x * (currentScale - scale),
      y: position.y + pivot.y * (currentScale - scale),
    }
    for (const target of [area, anchor]) {
      const { left, top, right, bottom } = target
      next.x += shiftInto(
        next.x + left * scale,
        next.x + right * scale,
        view.left + PADDING,
        view.right - PADDING,
      )
      next.y += shiftInto(
        next.y + top * scale,
        next.y + bottom * scale,
        view.top + PADDING,
        view.bottom - PADDING,
      )
    }
    isAnimated.value = true
    hasMoved.value = true
    moveTo(next)
  }

  function hold(x: number, y: number): void {
    const { scale, ...position } = transform.value
    isAnimated.value = true
    hasMoved.value = true
    moveTo({ scale, x: position.x - x * scale, y: position.y - y * scale })
  }

  function onPointerDown(event: PointerEvent): void {
    // macOS 的 Ctrl + 点击是右键菜单，之后收不到松手
    if (isList() || event.button !== 0 || event.ctrlKey) return
    if (pointers.size === 0) {
      start = { x: event.clientX, y: event.clientY }
      shouldIgnoreClick = false
      grabbed = event.target instanceof Element ? grab(event.target) : undefined
    } else {
      // 第二根手指放上来：改成缩放画布，正在拖的节点就停在这里
      if (isDragging.value) grabbed?.drop()
      grabbed = undefined
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }

  /** 两根手指：距离的变化是缩放，中点的变化是平移 */
  function pinch(id: number, point: Point): void {
    const [other] = [...pointers].filter(([key]) => key !== id).map(([, value]) => value)
    const previous = pointers.get(id)
    if (!other || !previous) return
    const distance = (a: Point): number => Math.hypot(a.x - other.x, a.y - other.y)
    const { x, y, scale } = transform.value
    moveTo({ scale, x: x + (point.x - previous.x) / 2, y: y + (point.y - previous.y) / 2 })
    const middle = toFrame({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 })
    zoomAt(middle, scale * (distance(point) / Math.max(distance(previous), 1)))
  }

  function onPointerMove(event: PointerEvent): void {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    // 还没抓住指针时在画框外面松手，画框收不到：鼠标回来时按键已经松开了
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      onPointerUp(event)
      return
    }
    const point = { x: event.clientX, y: event.clientY }
    if (!isDragging.value) {
      const moved = Math.hypot(point.x - start.x, point.y - start.y)
      if (moved < DRAG_THRESHOLD && pointers.size < 2) return
      isDragging.value = true
      isAnimated.value = false
      hasMoved.value = true
      shouldIgnoreClick = true
    }
    // 拖出画框、松手也收得到事件。等确定是拖动再抓：一按下就抓，节点收不到点击
    frame.value?.setPointerCapture(event.pointerId)
    const { x, y, scale } = transform.value
    if (pointers.size > 1) {
      pinch(event.pointerId, point)
    } else if (grabbed) {
      grabbed.move((point.x - previous.x) / scale, (point.y - previous.y) / scale)
    } else {
      moveTo({ scale, x: x + point.x - previous.x, y: y + point.y - previous.y })
    }
    pointers.set(event.pointerId, point)
  }

  function onPointerUp(event: PointerEvent): void {
    pointers.delete(event.pointerId)
    if (pointers.size > 0) return
    if (isDragging.value) grabbed?.drop()
    grabbed = undefined
    isDragging.value = false
  }

  function onClickCapture(event: MouseEvent): void {
    // detail 为 0 是键盘触发的点击，不会是拖动带来的
    if (shouldIgnoreClick && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    shouldIgnoreClick = false
  }

  function onWheel(event: WheelEvent): void {
    if (isList()) return
    // 触控板双指捏合时，浏览器给的是带 ctrlKey 的 wheel
    const isZoom = event.ctrlKey || event.metaKey
    event.preventDefault()
    isAnimated.value = false
    // 有的浏览器按行给滚动量
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
    const { x, y, scale } = transform.value
    if (isZoom) {
      const delta = clamp(event.deltaY * unit, -30, 30)
      zoomAt(toFrame({ x: event.clientX, y: event.clientY }), scale * Math.exp(-delta * 0.01))
    } else {
      moveTo({ scale, x: x - event.deltaX * unit, y: y - event.deltaY * unit })
      hasMoved.value = true
    }
  }

  onMounted(() => {
    if (!frame.value) return
    observer = new ResizeObserver(settle)
    observer.observe(frame.value)
  })
  onBeforeUnmount(() => observer?.disconnect())

  return {
    transform,
    isDragging,
    isAnimated,
    isReady,
    hasMoved,
    percent: computed(() => Math.round(transform.value.scale * 100)),
    canZoomIn: computed(() => transform.value.scale < MAX_SCALE),
    canZoomOut: computed(() => transform.value.scale > MIN_SCALE),
    zoomBy,
    fit,
    reveal,
    hold,
    settle,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClickCapture,
    onWheel,
  }
}
