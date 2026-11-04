export interface User {
  id: number
  name: string
}

// 联合类型等 interface 表达不了的，仍然用 type
export type Role = 'admin' | 'member'
