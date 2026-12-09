/**
 * 帧循环的实现。所有回调共用一次 requestAnimationFrame，每帧按 read → update → render 的顺序执行：
 * 所有读 DOM 的回调都排在写 DOM 的回调前面，浏览器每帧只需要计算一次布局。
 *
 * 和 Motion 的 frame（motion-dom）接口一致，行为上有以下几处不同（test/motion.test.ts 对照两边）：
 * - 一个回调抛错不影响其他回调，错误交给 reportError 报出来，和原生 requestAnimationFrame 一样；
 *   Motion 的循环遇到抛错会永久停掉
 * - 每次需要下一帧时才取 globalThis.requestAnimationFrame，测试里装上的假计时器能控制它；
 *   Motion 在 import 时就存下了它。全局的 rAF 换过（测试里装上、卸掉假计时器）之后，下一次安排回调时改用新的重新申请；
 *   换过之后一直没有再安排回调的话，要等用旧的申请的那一帧，旧的不来（假计时器已经卸掉）循环就停着
 * - cancelFrame 对这一帧里还没执行到的回调也生效；Motion 只取消下一帧的
 * - 所有回调都取消后撤回已经申请的那一帧；Motion 让那一帧照样执行，什么也不做。
 *   delta 因此有一处不同：撤回之后、在之后的任务里（还没到下一帧）重新安排，我们按循环停过算（60fps），Motion 接着上一帧算。
 *   同一段同步代码里重新安排（`cancelFrame(tick); frame.update(tick, true)`）两边一样，都接着上一帧算
 * - timestamp 是 rAF 回调拿到的时间戳（这一帧开始的时间，所有 rAF 回调共用）；Motion 用的是开始执行时的 performance.now()
 */

/** 每帧传给回调的数据 */
export interface FrameData {
  /** 距离上一帧的毫秒数：循环刚启动时按 60fps 算，最多 40（切回标签页时不会一下子跳很大） */
  readonly delta: number
  /** 这一帧开始的时间，和 requestAnimationFrame 回调拿到的时间戳一致 */
  readonly timestamp: number
}

export type FrameCallback = (data: FrameData) => void

/**
 * 安排一个回调在下一帧的某一步执行，返回传入的回调（取消时用）。
 * `shouldKeepAlive` 为 true 时每帧都执行，直到 cancelFrame（Motion 叫它 keepAlive）。同一个函数在同一步里只会排一次
 */
export type Schedule = (callback: FrameCallback, shouldKeepAlive?: boolean) => FrameCallback

export interface Frame {
  /** 读 DOM：量尺寸、位置、滚动距离 */
  read: Schedule
  /** 计算：根据读到的值和时间算出要写的值，不碰 DOM */
  update: Schedule
  /** 写 DOM：改样式、类名、属性 */
  render: Schedule
}

export interface FrameLoop {
  frame: Frame
  cancelFrame: (callback: FrameCallback) => void
}

const STEPS = ['read', 'update', 'render'] as const

/** 循环刚启动时按 60fps 算的一帧 */
const DEFAULT_DELTA = 1000 / 60
/** 两帧间隔的上限：切回标签页、调试断点之后不会一下子跳过很多状态 */
const MAX_DELTA = 40

interface Step {
  /** 这一帧正在执行的回调 */
  current: Set<FrameCallback>
  /** 排到下一次执行这一步时的回调 */
  pending: Set<FrameCallback>
  keepAlive: Set<FrameCallback>
}

/** 报告回调里抛出的错误，不中断循环：浏览器里是 reportError（和未捕获的错误一样出现在控制台、触发 window.onerror） */
function report(error: unknown): void {
  // 直接写全局名字（不经 globalThis 取属性）：每次调用时按当前的全局变量解析，测试里替换掉也能生效
  if (typeof reportError === 'function') {
    reportError(error)
  } else {
    queueMicrotask(() => {
      throw error
    })
  }
}

export function createFrameLoop(): FrameLoop {
  const steps = STEPS.map((): Step => ({
    current: new Set(),
    pending: new Set(),
    keepAlive: new Set(),
  }))
  /** 已经申请、还没执行的那一帧：用哪个 requestAnimationFrame 申请的，以及它返回的 id */
  let requested: { requestFrame: typeof requestAnimationFrame; id: number } | undefined
  let isProcessing = false
  /** 上一帧的时间戳；undefined 表示循环停过，下一帧按默认间隔算 */
  let lastTimestamp: number | undefined

  const hasPending = (): boolean => steps.some((step) => step.pending.size > 0)

  function request(): void {
    // 每次调用时才解析全局的 requestAnimationFrame：测试里在 import 之后装上的假计时器也能接管。
    // 没有 rAF 的环境（服务端渲染）什么都不做。
    // 已经申请过就不再申请；但全局的 rAF 换过了（测试里装上或卸掉假计时器）时，之前申请的那一帧可能永远不会来，
    // 用新的重新申请，旧的那一帧要是来了也不处理。只有安排回调时才会走到这里检查：换过之后没有再安排回调，就还在等旧的那一帧
    if (
      isProcessing ||
      typeof requestAnimationFrame !== 'function' ||
      requested?.requestFrame === requestAnimationFrame
    ) {
      return
    }
    const entry = { requestFrame: requestAnimationFrame, id: 0 }
    requested = entry
    entry.id = requestAnimationFrame((timestamp) => {
      if (requested === entry) process(timestamp)
    })
  }

  /** 没有任何回调了：撤回已经申请的那一帧，循环停下 */
  function stopIfIdle(): void {
    if (isProcessing || !requested || hasPending()) return
    const { requestFrame, id } = requested
    requested = undefined
    // 只撤回用当前这个 rAF 申请的：换过的话 id 对不上
    if (typeof cancelAnimationFrame === 'function' && requestFrame === requestAnimationFrame) {
      cancelAnimationFrame(id)
    }
    // 同一段同步代码里又安排了回调（`cancelFrame(tick); frame.update(tick, true)` 重新启动）时，
    // 和 Motion 一样，下一帧的 delta 接着上一帧算；这段代码结束时还没有回调，才算循环停过
    queueMicrotask(() => {
      if (!requested) lastTimestamp = undefined
    })
  }

  function process(timestamp: number): void {
    requested = undefined
    isProcessing = true
    const delta =
      lastTimestamp === undefined
        ? DEFAULT_DELTA
        : Math.max(Math.min(timestamp - lastTimestamp, MAX_DELTA), 1)
    lastTimestamp = timestamp
    const data: FrameData = { delta, timestamp }

    for (const step of steps) {
      // 这一步执行期间安排到同一步的回调进 pending，留到下一帧；安排到后面几步的，这一帧就会执行
      const queue = step.pending
      step.pending = step.current
      step.current = queue
      for (const callback of queue) {
        // 先从队列里拿掉再执行：回调里 cancelFrame 自己、或重新安排自己，都按下一帧处理
        queue.delete(callback)
        if (step.keepAlive.has(callback)) step.pending.add(callback)
        try {
          callback(data)
        } catch (error) {
          report(error)
        }
      }
    }

    isProcessing = false
    if (hasPending()) request()
    else lastTimestamp = undefined
  }

  function schedule(step: Step): Schedule {
    return (callback, shouldKeepAlive = false) => {
      if (shouldKeepAlive) step.keepAlive.add(callback)
      step.pending.add(callback)
      request()
      return callback
    }
  }

  const [read, update, render] = steps as [Step, Step, Step]
  return {
    frame: { read: schedule(read), update: schedule(update), render: schedule(render) },
    cancelFrame(callback) {
      for (const step of steps) {
        // 也从这一帧还没执行到的回调里拿掉：Set 的遍历会跳过已经删除的元素
        step.current.delete(callback)
        step.pending.delete(callback)
        step.keepAlive.delete(callback)
      }
      stopIfIdle()
    },
  }
}
