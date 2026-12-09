/**
 * 帧循环的行为：执行顺序、每帧都执行、取消、出错不影响其他回调、两帧间隔。
 * 每个用例新建一个循环，用手动推进的 requestAnimationFrame 一帧一帧地看。
 */

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ManualFrames } from './helpers.ts'
import type { FrameLoop, FrameData } from '../src/loop.ts'

import { createFrameLoop } from '../src/loop.ts'
import { installManualFrames } from './helpers.ts'

interface Context {
  frames: ManualFrames
  loop: FrameLoop
  /** 回调的执行记录 */
  log: string[]
}

/** 每个用例的手动 rAF、新的循环和执行记录 */
const t = {} as Context

beforeEach(() => {
  Object.assign(t, { frames: installManualFrames(), loop: createFrameLoop(), log: [] })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/** 一个只记下自己名字的回调 */
function record(name: string): () => void {
  return () => {
    t.log.push(name)
  }
}

describe('执行顺序', () => {
  it('不论安排的先后，每帧按 read → update → render 执行', () => {
    const { frame } = t.loop
    frame.render(record('render'))
    frame.update(record('update'))
    frame.read(record('read'))
    expect(t.log).toEqual([])
    t.frames.tick()
    expect(t.log).toEqual(['read', 'update', 'render'])
  })

  it('所有回调共用一次 requestAnimationFrame', () => {
    for (let index = 0; index < 10; index++) t.loop.frame.read(record(`read ${index}`))
    for (let index = 0; index < 10; index++) t.loop.frame.render(record(`render ${index}`))
    expect(t.frames.requested).toBe(1)
  })

  it('同一步里按安排的先后执行', () => {
    t.loop.frame.read(record('a'))
    t.loop.frame.read(record('b'))
    t.frames.tick()
    expect(t.log).toEqual(['a', 'b'])
  })

  it('同一个函数在同一步里只排一次', () => {
    const callback = record('read')
    t.loop.frame.read(callback)
    t.loop.frame.read(callback)
    t.frames.tick()
    expect(t.log).toEqual(['read'])
  })

  it('只执行一次的回调执行完就结束，没有新的安排时不再申请下一帧', () => {
    t.loop.frame.read(record('read'))
    t.frames.tick()
    t.frames.tick()
    expect(t.log).toEqual(['read'])
    expect(t.frames.requested).toBe(0)
  })
})

describe('在回调里安排新的回调', () => {
  it('read 里安排 render：这一帧就执行', () => {
    t.loop.frame.read(() => {
      t.log.push('read')
      t.loop.frame.render(record('render'))
    })
    t.frames.tick()
    expect(t.log).toEqual(['read', 'render'])
  })

  it('render 里安排 read：下一帧执行', () => {
    t.loop.frame.render(() => {
      t.log.push('render')
      t.loop.frame.read(record('read'))
    })
    t.frames.tick()
    expect(t.log).toEqual(['render'])
    t.frames.tick()
    expect(t.log).toEqual(['render', 'read'])
  })

  it('同一步里安排同一步：下一帧执行', () => {
    t.loop.frame.read(() => {
      t.log.push('first')
      t.loop.frame.read(record('second'))
    })
    t.frames.tick()
    expect(t.log).toEqual(['first'])
    t.frames.tick()
    expect(t.log).toEqual(['first', 'second'])
  })
})

describe('每帧都执行（keepAlive）', () => {
  it('每帧都执行，直到 cancelFrame', () => {
    const tick = t.loop.frame.update(record('update'), true)
    t.frames.tick()
    t.frames.tick()
    t.frames.tick()
    t.loop.cancelFrame(tick)
    t.frames.tick()
    expect(t.log).toEqual(['update', 'update', 'update'])
    expect(t.frames.requested).toBe(0)
  })

  it('在回调里取消自己', () => {
    let count = 0
    const tick = (): void => {
      count++
      if (count === 2) t.loop.cancelFrame(tick)
    }
    t.loop.frame.update(tick, true)
    for (let index = 0; index < 5; index++) t.frames.tick()
    expect(count).toBe(2)
  })
})

describe('cancelFrame', () => {
  it('取消还没执行的回调', () => {
    const callback = t.loop.frame.read(record('read'))
    t.loop.cancelFrame(callback)
    t.frames.tick()
    expect(t.log).toEqual([])
  })

  it('不论安排在哪一步都能取消', () => {
    const callback = record('callback')
    t.loop.frame.read(callback)
    t.loop.frame.render(callback)
    t.loop.cancelFrame(callback)
    t.frames.tick()
    expect(t.log).toEqual([])
  })

  it('同一步里前面的回调取消后面的：这一帧就不执行（Motion 仍会执行）', () => {
    const second = record('second')
    t.loop.frame.read(() => {
      t.log.push('first')
      t.loop.cancelFrame(second)
    })
    t.loop.frame.read(second)
    t.frames.tick()
    expect(t.log).toEqual(['first'])
  })

  it('read 里取消这一帧的 render', () => {
    const render = record('render')
    t.loop.frame.read(() => {
      t.loop.cancelFrame(render)
    })
    t.loop.frame.render(render)
    t.frames.tick()
    expect(t.log).toEqual([])
  })
})

describe('回调抛错', () => {
  it('不影响同一帧和之后的回调，错误交给 reportError', () => {
    const reportError = vi.fn()
    vi.stubGlobal('reportError', reportError)
    const error = new Error('boom')
    t.loop.frame.read(() => {
      throw error
    })
    t.loop.frame.read(record('read'))
    t.loop.frame.render(record('render'))
    t.frames.tick()
    expect(t.log).toEqual(['read', 'render'])
    expect(reportError).toHaveBeenCalledWith(error)

    t.loop.frame.read(record('next read'))
    t.frames.tick()
    expect(t.log).toEqual(['read', 'render', 'next read'])
  })

  it('每帧都执行的回调抛错后，下一帧照样执行', () => {
    vi.stubGlobal('reportError', vi.fn())
    let count = 0
    t.loop.frame.update(() => {
      count++
      throw new Error(`第 ${count} 次`)
    }, true)
    t.frames.tick()
    t.frames.tick()
    expect(count).toBe(2)
  })

  it('没有 reportError 的环境：在微任务里重新抛出，仍然是未捕获的错误', () => {
    vi.stubGlobal('reportError', undefined)
    const microtasks: (() => void)[] = []
    vi.stubGlobal('queueMicrotask', (task: () => void) => {
      microtasks.push(task)
    })
    const error = new Error('boom')
    t.loop.frame.read(() => {
      throw error
    })
    t.loop.frame.read(record('read'))
    t.frames.tick()
    expect(t.log).toEqual(['read'])
    expect(microtasks).toHaveLength(1)
    expect(() => microtasks[0]?.()).toThrow(error)
  })
})

describe('FrameData', () => {
  const collect = (): FrameData[] => {
    const seen: FrameData[] = []
    t.loop.frame.update((data) => {
      seen.push(data)
    }, true)
    return seen
  }

  it('timestamp 是 requestAnimationFrame 的时间戳', () => {
    const seen = collect()
    t.frames.tick(16)
    t.frames.tick(16)
    expect(seen.map((data) => data.timestamp)).toEqual([1016, 1032])
  })

  it('delta：启动时按 60fps 算，之后是两帧的间隔，最大 40、最小 1', () => {
    const seen = collect()
    t.frames.tick(16)
    t.frames.tick(20)
    t.frames.tick(500)
    t.frames.tick(0)
    expect(seen.map((data) => data.delta)).toEqual([1000 / 60, 20, 40, 1])
  })

  it('取消所有回调后，在同一段同步代码里重新安排：delta 接着上一帧算（和 Motion 一样）', () => {
    const seen: number[] = []
    const update = ({ delta }: FrameData): void => {
      seen.push(delta)
    }
    t.loop.frame.update(update, true)
    t.frames.tick(16)
    t.frames.tick(20)
    t.loop.cancelFrame(update)
    t.loop.frame.update(update, true)
    t.frames.tick(24)
    expect(seen).toEqual([1000 / 60, 20, 24])
  })

  it('取消所有回调后，到之后的任务里才重新安排：按循环停过算，delta 重新按 60fps 算', async () => {
    const seen: number[] = []
    const update = ({ delta }: FrameData): void => {
      seen.push(delta)
    }
    t.loop.frame.update(update, true)
    t.frames.tick(16)
    t.loop.cancelFrame(update)
    await Promise.resolve()
    t.loop.frame.update(update, true)
    t.frames.tick(24)
    expect(seen).toEqual([1000 / 60, 1000 / 60])
  })

  it('循环停过之后重新启动，delta 重新按 60fps 算', () => {
    const seen: number[] = []
    t.loop.frame.read(({ delta }) => {
      seen.push(delta)
    })
    t.frames.tick(16)
    t.loop.frame.read(({ delta }) => {
      seen.push(delta)
    })
    t.frames.tick(5000)
    expect(seen).toEqual([1000 / 60, 1000 / 60])
  })
})

describe('运行环境', () => {
  it('没有 requestAnimationFrame（服务端渲染）：可以安排，不执行也不报错', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const ssr = createFrameLoop()
    expect(() => ssr.frame.read(record('read'))).not.toThrow()
    expect(t.log).toEqual([])
  })

  it('每次需要下一帧时才取 requestAnimationFrame：创建循环之后才装上的也能用', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const late = createFrameLoop()
    const later = installManualFrames()
    late.frame.read(record('read'))
    later.tick()
    expect(t.log).toEqual(['read'])
  })

  it('所有回调都取消后，撤回已经申请的那一帧', () => {
    const cancelAnimationFrame = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
    const tick = t.loop.frame.update(record('update'), true)
    t.frames.tick()
    t.loop.cancelFrame(tick)
    expect(cancelAnimationFrame).toHaveBeenCalledOnce()
  })

  it('换了 requestAnimationFrame 之后没有再安排回调：还在等旧的那一帧，旧的来了照常执行，下一帧改用新的', () => {
    const before = installManualFrames()
    t.loop = createFrameLoop()
    t.loop.frame.update(record('update'), true)
    const after = installManualFrames()
    // 新的 rAF 上没有申请过：旧的那一帧不来（比如假计时器已经卸掉），循环就停在这里
    expect(after.requested).toBe(0)
    after.tick()
    expect(t.log).toEqual([])
    before.tick()
    expect(t.log).toEqual(['update'])
    expect(after.requested).toBe(1)
    after.tick()
    expect(t.log).toEqual(['update', 'update'])
  })

  it('换了 requestAnimationFrame（如卸掉假计时器）之后再安排回调：用新的重新申请，旧的那一帧来了也不重复执行', () => {
    const before = installManualFrames()
    t.loop = createFrameLoop()
    t.loop.frame.update(record('update'), true)
    const after = installManualFrames()
    t.loop.frame.read(record('read'))
    after.tick()
    expect(t.log).toEqual(['read', 'update'])
    before.tick()
    expect(t.log).toEqual(['read', 'update'])
    after.tick()
    expect(t.log).toEqual(['read', 'update', 'update'])
  })
})
