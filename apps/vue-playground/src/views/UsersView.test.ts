import { mount } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

import { server } from '@/mocks/server'

import UsersView from './UsersView.vue'

function mountView() {
  // 每个测试一个新的 QueryClient，缓存不串；失败不重试，错误状态马上出现
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(UsersView, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
}

describe('UsersView', () => {
  it('显示 mocks/handlers.ts 返回的用户', async () => {
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('张三')
    })
    expect(wrapper.text()).toContain('管理员')
  })

  it('输入停止后按关键字重新请求', async () => {
    const wrapper = mountView()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('李四')
    })
    await wrapper.find('input').setValue('张')
    await vi.waitFor(() => {
      expect(wrapper.text()).not.toContain('李四')
      expect(wrapper.text()).toContain('张小明')
    })
  })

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
