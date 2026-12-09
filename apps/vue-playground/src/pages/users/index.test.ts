import { http, HttpResponse } from 'msw'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

import { server } from '@/mocks/server'

import UsersPage from './index.vue'

function mountView() {
  // 每个测试一个新的 QueryClient，缓存不串；失败不重试，错误状态马上出现
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // 列表里的 RouterLink 换成桩：这里只测页面本身，不装路由
  return mount(UsersPage, {
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('用户列表页', () => {
  it('显示 mocks/handlers.ts 返回的用户', async () => {
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('张三')
    })
    expect(wrapper.text()).toContain('管理员')
  })

  it('名字链接到详情页', async () => {
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('张三')
    })
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({
      name: '/users/[id]',
      params: { id: 1 },
    })
  })

  it('输入停止后按关键字重新请求', async () => {
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('李四')
    })
    await wrapper.find('input').setValue('张')
    // 要等真实的 300ms debounce 再加一次请求：单独跑很快，pnpm verify 里和其他包的测试并行时会慢好几倍，
    // waitFor 默认的 1 秒容易偶发超时；整个测试的超时也跟着放宽（默认 5 秒）
    await vi.waitFor(
      () => {
        expect(wrapper.text()).not.toContain('李四')
        expect(wrapper.text()).toContain('张小明')
      },
      { timeout: 3000 },
    )
  }, 10_000)

  it('接口出错时显示错误', async () => {
    server.use(
      http.get('/api/users', () => HttpResponse.json({ message: '服务器出错' }, { status: 500 })),
    )
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.find('[role="alert"]').text()).toContain('500')
    })
  })
})
