import { mount } from '@vue/test-utils'

import FrameView from './FrameView.vue'

/** @ruleo/frame 每次需要下一帧时才取 requestAnimationFrame，组件加载之后装上的假计时器也能接管 */
function useFakeFrames(): void {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('FrameView', () => {
  it('点一帧一帧地向指针靠近', async () => {
    useFakeFrames()
    const wrapper = mount(FrameView)
    await wrapper
      .get('[data-testid="follow-area"]')
      .trigger('pointermove', { clientX: 100, clientY: 50 })
    const dot = wrapper.get<HTMLElement>('[data-testid="follow-dot"]').element

    vi.advanceTimersToNextFrame()
    const first = dot.style.transform
    vi.advanceTimersToNextFrame()
    expect(first).toMatch(/^translate\(/)
    expect(dot.style.transform).not.toBe(first)
    wrapper.unmount()
  })

  it('一个回调抛错，循环照常执行，错误报出来', async () => {
    useFakeFrames()
    const reportError = vi.fn()
    vi.stubGlobal('reportError', reportError)
    const wrapper = mount(FrameView)
    await wrapper.get('button').trigger('click')
    vi.advanceTimersToNextFrame()
    vi.advanceTimersToNextFrame()
    await wrapper.vm.$nextTick()
    expect(reportError).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-testid="frame-count"]').text()).toBe('已执行 2 帧')
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
