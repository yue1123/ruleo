// expect: import/consistent-type-specifier-style, @typescript-eslint/no-import-type-side-effects
import { type ReactNode } from 'react'

// expect: @typescript-eslint/consistent-type-definitions
export type User = {
  id: number
}

export interface Service {
  // expect: @typescript-eslint/method-signature-style
  load(id: number): User
}

// expect: @typescript-eslint/no-explicit-any
export function parse(input: any): ReactNode {
  return input
}

// 只放过前后两个下划线、全大写的编译期开关，别的前导下划线照样报
export const flags = {
  __APP_FLAG__: true,
  // expect: @typescript-eslint/naming-convention
  __private: 1,
}
