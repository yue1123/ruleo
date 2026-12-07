<script setup lang="ts">
/* eslint-disable no-restricted-globals -- 首页的 canvas 动画只往画布上画、不读写 DOM，不需要 @ruleo/frame 的读写分步；滚出视口时自己停下 */

import { useData } from 'vitepress'
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'

import type { View, Point, Palette, SceneFactory } from './scenes/shared'

import { PALETTE_KEYS } from './scenes/shared'

const props = defineProps<{
  /** 动画方案 */
  factory: SceneFactory
  /** 给读屏软件的说明 */
  label: string
}>()

const canvas = ref<HTMLCanvasElement>()
const cleanups: (() => void)[] = []
const { isDark } = useData()

/** 颜色写在画布的 `--sc-*` CSS 变量里（跟随 VitePress 主题） */
function readPalette(element: HTMLElement): Palette {
  const style = getComputedStyle(element)
  return Object.fromEntries(
    PALETTE_KEYS.map((name) => [name, style.getPropertyValue(`--sc-${name}`).trim()]),
  ) as Palette
}

onMounted(() => {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return

  const view: View = {
    context,
    width: 0,
    height: 0,
    bleed: 0,
    palette: readPalette(element),
    isReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
  const scene = props.factory(view)
  let dpr = 1
  let now = 0
  let last = 0
  let raf = 0
  let isRunning = false

  const render = (dt: number): void => {
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, view.width, view.height)
    scene.frame(now, dt)
  }
  const loop = (time: number): void => {
    if (!isRunning) return
    // 一帧最多前进 50ms：切回标签页时不会一下子跳过很多状态；rAF 的时间戳可能早于 start 时记下的 performance.now()，不能为负
    const dt = Math.min(Math.max(time - last, 0), 50)
    last = time
    now += dt
    render(dt)
    raf = requestAnimationFrame(loop)
  }
  const start = (): void => {
    if (isRunning || view.isReducedMotion) return
    isRunning = true
    last = performance.now()
    raf = requestAnimationFrame(loop)
  }
  const stop = (): void => {
    isRunning = false
    cancelAnimationFrame(raf)
  }
  const redraw = (): void => {
    if (!isRunning) render(0)
  }
  const local = (event: MouseEvent): Point => {
    const rect = element.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const resize = new ResizeObserver(([entry]) => {
    if (!entry) return
    dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
    view.width = entry.contentRect.width
    view.height = entry.contentRect.height
    // 使用方用 --scene-bleed（像素数，不带单位）告诉画布：底部这一段是往下一屏淡出用的，不算进取景
    view.bleed = Number(getComputedStyle(element).getPropertyValue('--scene-bleed')) || 0
    element.width = Math.round(view.width * dpr)
    element.height = Math.round(view.height * dpr)
    // 不播放动画时（prefers-reduced-motion），效果自己会直接画出开场结束后的样子
    render(0)
  })
  resize.observe(element)

  // 切换暗色模式后，等 <html> 上的 class 和 CSS 变量生效（下一帧）再读颜色
  const stopTheme = watch(isDark, () => {
    requestAnimationFrame(() => {
      view.palette = readPalette(element)
      redraw()
    })
  })

  // 滚出视口时停掉动画
  const visible = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) start()
    else stop()
  })
  visible.observe(element)

  const onMove = (event: PointerEvent): void => {
    scene.pointer(local(event))
    redraw()
  }
  const onLeave = (): void => {
    scene.pointer()
    redraw()
  }
  const onClick = (event: MouseEvent): void => {
    scene.click(local(event))
    redraw()
  }
  // 可以拖动的效果：按下时捕获指针，拖出画布也继续跟着
  const onDown = (event: PointerEvent): void => {
    if (!scene.press) return
    element.setPointerCapture(event.pointerId)
    scene.press(local(event))
  }
  const onUp = (): void => {
    scene.release?.()
  }
  if (scene.press) element.dataset.draggable = ''
  element.addEventListener('pointermove', onMove)
  element.addEventListener('pointerleave', onLeave)
  element.addEventListener('click', onClick)
  element.addEventListener('pointerdown', onDown)
  element.addEventListener('pointerup', onUp)
  element.addEventListener('pointercancel', onUp)

  cleanups.push(() => {
    stop()
    resize.disconnect()
    stopTheme()
    visible.disconnect()
    element.removeEventListener('pointermove', onMove)
    element.removeEventListener('pointerleave', onLeave)
    element.removeEventListener('click', onClick)
    element.removeEventListener('pointerdown', onDown)
    element.removeEventListener('pointerup', onUp)
    element.removeEventListener('pointercancel', onUp)
  })
})

onBeforeUnmount(() => {
  for (const cleanup of cleanups) cleanup()
})
</script>

<template>
  <canvas ref="canvas" class="canvas" role="img" :aria-label="label" />
</template>

<style scoped>
.canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: pan-y;
  --sc-bg: var(--vp-c-bg);
  --sc-text: var(--vp-c-text-1);
  /* 最下层方板的颜色 */
  --sc-tint: #5b4fc4;
  /* 金字塔外壳从文字色渐变到这个深蓝（左上白、右下蓝） */
  --sc-deep: #2f45d0;
  --sc-react: #0e9fc4;
  --sc-vue: #2f9e6e;
  --sc-vite: #8b5cf6;
}

.canvas[data-draggable] {
  cursor: grab;
}

.canvas[data-draggable]:active {
  cursor: grabbing;
}

.dark .canvas {
  --sc-tint: #a89cff;
  --sc-deep: #4f6bff;
  --sc-react: #61dafb;
  --sc-vue: #42b883;
  --sc-vite: #a78bfa;
}
</style>
