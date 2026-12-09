import type { Ref } from 'vue'

import { ref, onMounted, onBeforeUnmount } from 'vue'

interface PlaybackOptions {
  /** 一共几步 */
  total: number
  /** 每一步之间的间隔 */
  stepMs: number
  /** 播放完之后停留几步再重来 */
  holdSteps: number
}

/**
 * 原理动画的自动循环播放：只在看得见的时候一步一步地播放，滚出视口就停下。
 * shown 是已经发生了几步，初始是全部发生完：服务端渲染、用户要求减弱动态效果、不在视口里时，显示播放完的样子。
 * root 是动画的根元素，按它是否在视口里开始和停止
 */
export function useStepPlayback(
  root: Readonly<Ref<HTMLElement | undefined>>,
  { total, stepMs, holdSteps }: PlaybackOptions,
): {
  shown: Ref<number>
  /** 这一步是跳过去的（从头开始、开始或停止播放），不是一步一步走过去的：画面不要做过渡 */
  isJumping: Ref<boolean>
} {
  const shown = ref(total)
  const isJumping = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let isRunning = false
  let observer: IntersectionObserver | undefined

  function tick(): void {
    const isRestart = shown.value >= total + holdSteps
    isJumping.value = isRestart
    shown.value = isRestart ? 0 : shown.value + 1
    timer = setTimeout(tick, stepMs)
  }

  function start(): void {
    if (isRunning) return
    isRunning = true
    isJumping.value = true
    shown.value = 0
    timer = setTimeout(tick, stepMs)
  }

  function stop(): void {
    isRunning = false
    clearTimeout(timer)
    isJumping.value = true
    shown.value = total
  }

  onMounted(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value) return
    observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) start()
      else stop()
    })
    observer.observe(root.value)
  })

  onBeforeUnmount(() => {
    observer?.disconnect()
    stop()
  })

  return { shown, isJumping }
}
