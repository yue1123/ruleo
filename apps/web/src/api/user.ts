import type { User } from '@/types/user'

import { request } from '@/utils/http'

/** 后端返回的原始结构，只在 api 层内部使用 */
interface UserDTO {
  id: number
  name: string
  email: string
}

const toUser = (dto: UserDTO): User => ({ id: dto.id, name: dto.name, email: dto.email })

export async function fetchUsers(): Promise<User[]> {
  const list = await request<UserDTO[]>('https://jsonplaceholder.typicode.com/users')
  return list.map((dto) => toUser(dto))
}
