// @vitest-environment jsdom
/**
 * 使用方的测试里用 Vitest 的假计时器控制帧：模块在 import 时已经加载，假计时器是之后才装上的。
 * Motion 的 frame 在 import 时就存下了 requestAnimationFrame，同样的写法控制不了它。
 */

import { it, vi, expect, afterEach } from 'vitest'
import { frame as motionFrame, cancelFrame as motionCancelFrame } from 'motion-dom'

import { frame, cancelFrame } from '../src/index.ts'

afterEach(() => {
  vi.useRealTimers()
})

it('vi.advanceTimersToNextFrame() 一帧一帧地推进', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  const log: string[] = []
  const tick = frame.update(() => {
    log.push('update')
  }, true)
  frame.render(() => {
    log.push('render')
  })

  expect(log).toEqual([])
  vi.advanceTimersToNextFrame()
  expect(log).toEqual(['update', 'render'])
  vi.advanceTimersToNextFrame()
  expect(log).toEqual(['update', 'render', 'update'])

  cancelFrame(tick)
  vi.advanceTimersToNextFrame()
  expect(log).toHaveLength(3)
})

it('对照：Motion 的 frame 不受假计时器控制', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  const log: string[] = []
  const update = (): void => {
    log.push('motion')
  }
  motionFrame.update(update)
  vi.advanceTimersToNextFrame()
  vi.advanceTimersToNextFrame()
  expect(log).toEqual([])
  motionCancelFrame(update)
})
