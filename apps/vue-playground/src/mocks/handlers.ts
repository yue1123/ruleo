// 开发环境（src/mocks/browser.ts）和测试（src/mocks/server.ts）共用的接口 mock，返回的数据按 api/ 里的 DTO 类型写

import { http, delay, HttpResponse } from 'msw'

import type { UserDto, CreateUserDto } from '@/api/user'

const users: UserDto[] = [
  { id: 1, userName: '张三', role: 'admin' },
  { id: 2, userName: '李四', role: 'member' },
  { id: 3, userName: '王五', role: 'member' },
  { id: 4, userName: '张小明', role: 'member' },
]

export const handlers = [
  http.get('/api/users', async ({ request }) => {
    const keyword = new URL(request.url).searchParams.get('keyword') ?? ''
    // 模拟网络耗时（测试里不等待），能在页面上看到加载状态
    await delay()
    return HttpResponse.json(users.filter((user) => user.userName.includes(keyword)))
  }),
  http.get<{ id: string }>('/api/users/:id', async ({ params }) => {
    const user = users.find((candidate) => String(candidate.id) === params.id)
    await delay()
    return user
      ? HttpResponse.json(user)
      : HttpResponse.json({ message: '用户不存在' }, { status: 404 })
  }),
  http.post<never, CreateUserDto>('/api/users', async ({ request }) => {
    const { userName: name } = await request.json()
    const user: UserDto = { id: users.length + 1, userName: name, role: 'member' }
    users.push(user)
    await delay()
    return HttpResponse.json(user, { status: 201 })
  }),
]
