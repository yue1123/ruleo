import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

import UserPage from '../[id].vue'

/** 只放这一个页面的路由（路由名和生成的一致），打开 id 对应的详情页 */
async function mountAt(id: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/users', name: 'Users', component: { template: '<div />' } },
      { path: '/users/:id', name: 'UsersId', component: UserPage },
    ],
  })
  await router.push({ name: 'UsersId', params: { id } })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(UserPage, {
    global: { plugins: [router, [VueQueryPlugin, { queryClient }]] },
  })
  return { router, wrapper }
}

describe('用户详情页', () => {
  it('按路由参数显示用户', async () => {
    const { wrapper } = await mountAt('1')
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toContain('张三')
    })
    expect(wrapper.text()).toContain('管理员')
  })

  it('路由参数变化时请求新的用户', async () => {
    const { router, wrapper } = await mountAt('1')
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toContain('张三')
    })
    await router.push({ name: 'UsersId', params: { id: '2' } })
    await vi.waitFor(() => {
      expect(wrapper.get('h1').text()).toContain('李四')
    })
  })

  it('用户不存在时显示错误', async () => {
    const { wrapper } = await mountAt('999')
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain('404')
    })
  })
})
