/**
 * 手动推进的 requestAnimationFrame：测试里一帧一帧地执行，看每一帧执行了什么。
 */

import { vi } from 'vitest'

export interface ManualFrames {
  /** 已经申请、还没执行的 rAF 回调数 */
  readonly requested: number
  /** 当前时间：上一帧传给 rAF 回调的时间戳 */
  readonly now: number
  /** 执行一帧：时间前进 `ms` 毫秒，执行这之前申请的所有 rAF 回调 */
  tick: (ms?: number) => void
}

/** 装上手动的 requestAnimationFrame（vi.unstubAllGlobals 时恢复） */
export function installManualFrames(): ManualFrames {
  const queue: FrameRequestCallback[] = []
  let now = 1000
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queue.push(callback)
    return queue.length
  })
  return {
    get requested() {
      return queue.length
    },
    get now() {
      return now
    },
    tick(ms = 16) {
      now += ms
      for (const callback of queue.splice(0)) callback(now)
    },
  }
}
