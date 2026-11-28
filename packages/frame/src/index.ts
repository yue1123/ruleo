/**
 * 逐帧执行的调度器，接口与 Motion 的 frame 一致（https://motion.dev/docs/frame）：
 *
 * ```ts
 * import { frame, cancelFrame } from '@ruleo/frame'
 *
 * frame.read(() => { width = element.offsetWidth })                 // 读 DOM
 * frame.render(() => { element.style.transform = `scaleX(${width})` }) // 写 DOM
 * const tick = frame.update(({ delta }) => { x += delta }, true)      // 每帧都执行
 * cancelFrame(tick)
 * ```
 *
 * 同一个页面里所有使用方共用一个循环，读和写分在不同的步骤里，所有组件的读都排在写前面。
 */

// 不带 .ts 后缀：仓库里的应用直接引用这份源码，用它们自己的 tsconfig 检查（没有开 allowImportingTsExtensions）
import { createFrameLoop } from './loop'

export type { Frame, Schedule, FrameData, FrameCallback } from './loop'

const loop = /* @__PURE__ */ createFrameLoop()

/** 安排回调在下一帧执行：`frame.read` 读 DOM、`frame.update` 计算、`frame.render` 写 DOM，第二个参数为 true 时每帧都执行 */
export const { frame } = loop

/** 取消 frame.read / update / render 安排的回调（要传同一个函数），包括每帧都执行的 */
export const { cancelFrame } = loop
