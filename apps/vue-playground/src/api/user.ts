import type { User } from '@/types/user'

import { request } from '@/utils/http'

/** 接口返回的用户（DTO）：字段和后端一致，mocks/ 也按它造数据；转换成 User 时把 role 换成 isAdmin */
export interface UserDto {
  id: number
  userName: string
  role: 'admin' | 'member'
}

/** 新增用户的请求体，mocks/ 按它解析 */
export type CreateUserDto = Pick<UserDto, 'userName'>

function toUser(dto: UserDto): User {
  return { id: dto.id, name: dto.userName, isAdmin: dto.role === 'admin' }
}

export async function searchUsers(keyword: string): Promise<User[]> {
  const dtos = await request<UserDto[]>(`/api/users?${new URLSearchParams({ keyword }).toString()}`)
  return dtos.map((dto) => toUser(dto))
}

export async function getUser(id: number): Promise<User> {
  return toUser(await request<UserDto>(`/api/users/${String(id)}`))
}

export async function createUser(name: string): Promise<User> {
  const dto = await request<UserDto>('/api/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userName: name } satisfies CreateUserDto),
  })
  return toUser(dto)
}
