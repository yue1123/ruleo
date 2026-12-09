/**
 * 和 Motion 的 frame（motion-dom）对照：同样的写法，两边执行的结果相同，
 * 这样 agent 照着 Motion 的文档写也不会错，项目以后换成 Motion 时业务代码不用改。
 * 不同的地方（见 src/loop.ts 开头）也在这里写明两边各自的表现；假计时器的那一处在 fake-timers.test.ts。
 *
 * Motion 的 timestamp、delta 取自 performance.now()，这里把它换成手动 rAF 的时钟，两边的时间才对得上。
 *
 * Motion 在 import 时就存下 requestAnimationFrame，所以要先装上手动的 rAF 再 import 它；
 * 它的循环是整个模块共用的（在 node_modules 里，vi.resetModules 不会重新加载），每个场景结束时都要把每帧执行的回调取消掉，
 * 会让它的循环停掉的「抛错」场景放在最后。
 */

import { it, vi, expect, describe, beforeAll } from 'vitest'

import type { FrameData, FrameLoop, FrameCallback } from '../src/loop.ts'

import { createFrameLoop } from '../src/loop.ts'
import { installManualFrames } from './helpers.ts'

/** 两边共用的手动 rAF，在 import motion-dom 之前装上 */
const frames = installManualFrames()
function tick(ms?: number): void {
  frames.tick(ms)
}

function useManualClock(): void {
  vi.spyOn(performance, 'now').mockImplementation(() => frames.now)
}
useManualClock()

/** Motion 的 frame 包装成和我们一样的接口，在 beforeAll 里填上 */
const motion = {} as FrameLoop

beforeAll(async () => {
  const { frame, cancelFrame } = await import('motion-dom')
  const adapt =
    (schedule: (callback: FrameCallback, shouldKeepAlive?: boolean) => unknown) =>
    (callback: FrameCallback, shouldKeepAlive?: boolean): FrameCallback => {
      schedule(callback, shouldKeepAlive)
      return callback
    }
  Object.assign(motion, {
    frame: { read: adapt(frame.read), update: adapt(frame.update), render: adapt(frame.render) },
    cancelFrame: (callback: FrameCallback) => {
      cancelFrame(callback)
    },
  })
})

/** 一个场景：用给定的实现安排回调、推进几帧，返回执行记录 */
type Scenario = (loop: FrameLoop, log: string[]) => void

function runBoth(scenario: Scenario): { ours: string[]; motion: string[] } {
  const ours: string[] = []
  scenario(createFrameLoop(), ours)
  const theirs: string[] = []
  scenario(motion, theirs)
  return { ours, motion: theirs }
}

/** 一个只记下自己名字的回调 */
function record(log: string[], name: string): () => void {
  return () => {
    log.push(name)
  }
}

/** 一个记下 delta 的回调 */
function recordDelta(log: string[]): FrameCallback {
  return ({ delta }: FrameData) => {
    log.push(`delta ${delta}`)
  }
}

const SAME: [string, Scenario][] = [
  [
    '按 read → update → render 执行',
    ({ frame }, log) => {
      frame.render(record(log, 'render'))
      frame.update(record(log, 'update'))
      frame.read(record(log, 'read'))
      tick()
    },
  ],
  [
    '同一个函数在同一步里只排一次',
    ({ frame }, log) => {
      const callback = record(log, 'read')
      frame.read(callback)
      frame.read(callback)
      tick()
    },
  ],
  [
    'read 里安排 render 在这一帧执行，render 里安排 read 在下一帧执行',
    ({ frame }, log) => {
      frame.read(() => {
        log.push('read 1')
        frame.render(() => {
          log.push('render 1')
          frame.read(record(log, 'read 2'))
        })
      })
      tick()
      log.push('—')
      tick()
    },
  ],
  [
    '同一步里安排同一步，下一帧执行',
    ({ frame }, log) => {
      frame.update(() => {
        log.push('update 1')
        frame.update(record(log, 'update 2'))
      })
      tick()
      log.push('—')
      tick()
    },
  ],
  [
    '每帧都执行，直到取消',
    ({ frame, cancelFrame }, log) => {
      let count = 0
      const update = (): void => {
        log.push(`update ${++count}`)
        if (count === 3) cancelFrame(update)
      }
      frame.update(update, true)
      for (let index = 0; index < 5; index++) tick()
    },
  ],
  [
    'delta：启动时按 60fps 算，之后是两帧的间隔，最大 40、最小 1',
    ({ frame, cancelFrame }, log) => {
      const update = frame.update(recordDelta(log), true)
      for (const ms of [16, 20, 500, 0]) tick(ms)
      cancelFrame(update)
      tick()
    },
  ],
  [
    '每帧都执行的回调取消后在同一段同步代码里重新安排：delta 接着上一帧算',
    ({ frame, cancelFrame }, log) => {
      const update = frame.update(recordDelta(log), true)
      tick(16)
      tick(20)
      cancelFrame(update)
      frame.update(update, true)
      tick(24)
      cancelFrame(update)
      // Motion 撤回不了已经申请的那一帧，推进一帧让它执行完
      tick()
    },
  ],
  [
    '执行前取消',
    ({ frame, cancelFrame }, log) => {
      const callback = frame.render(record(log, 'render'))
      cancelFrame(callback)
      frame.read(record(log, 'read'))
      tick()
    },
  ],
]

describe('和 Motion 一样', () => {
  it.each(SAME)('%s', (_, scenario) => {
    const { ours, motion: theirs } = runBoth(scenario)
    expect(ours.length).toBeGreaterThan(0)
    expect(ours).toEqual(theirs)
    expect(frames.requested).toBe(0)
  })
})

describe('和 Motion 不同的地方', () => {
  it('同一步里前面的回调取消后面的：我们的这一帧就不执行；Motion 仍会执行', () => {
    const scenario: Scenario = ({ frame, cancelFrame }, log) => {
      const second = record(log, 'second')
      frame.read(() => {
        log.push('first')
        cancelFrame(second)
      })
      frame.read(second)
      tick()
    }
    const { ours, motion: theirs } = runBoth(scenario)
    expect(ours).toEqual(['first'])
    expect(theirs).toEqual(['first', 'second'])
  })

  it('所有回调取消后，到之后的任务里（还没到下一帧）才重新安排：我们的 delta 按 60fps 重新算；Motion 接着上一帧算', async () => {
    const scenario = async ({ frame, cancelFrame }: FrameLoop, log: string[]): Promise<void> => {
      const update = frame.update(recordDelta(log), true)
      tick(16)
      tick(20)
      cancelFrame(update)
      await Promise.resolve()
      frame.update(update, true)
      tick(24)
      cancelFrame(update)
      tick()
    }
    const ours: string[] = []
    await scenario(createFrameLoop(), ours)
    const theirs: string[] = []
    await scenario(motion, theirs)
    expect(ours).toEqual([`delta ${1000 / 60}`, 'delta 20', `delta ${1000 / 60}`])
    expect(theirs).toEqual([`delta ${1000 / 60}`, 'delta 20', 'delta 24'])
    expect(frames.requested).toBe(0)
  })

  it('timestamp：我们的是 rAF 回调拿到的时间戳；Motion 的是开始执行时的 performance.now()', () => {
    vi.spyOn(performance, 'now').mockReturnValue(123_456)
    const scenario: Scenario = ({ frame }, log) => {
      frame.update(({ timestamp }) => {
        log.push(`timestamp ${timestamp}`)
      })
      tick(16)
    }
    const { ours, motion: theirs } = runBoth(scenario)
    useManualClock()
    expect(ours).toEqual([`timestamp ${frames.now - 16}`])
    expect(theirs).toEqual(['timestamp 123456'])
  })

  // 放在最后：Motion 的循环会就此停掉
  it('回调抛错：我们的照常执行其他回调；Motion 的循环停掉', () => {
    vi.stubGlobal('reportError', vi.fn())
    const throwing: Scenario = ({ frame }, log) => {
      frame.read(() => {
        throw new Error('boom')
      })
      frame.render(record(log, 'render'))
      try {
        tick()
      } catch {
        log.push('rAF 回调抛出了错误')
      }
      frame.read(record(log, 'next read'))
      tick()
    }
    const { ours, motion: theirs } = runBoth(throwing)
    expect(ours).toEqual(['render', 'next read'])
    expect(theirs).toEqual(['rAF 回调抛出了错误'])
  })
})
