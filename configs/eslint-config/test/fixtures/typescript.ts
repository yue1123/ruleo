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

// 接口数据直接用后端的字段名：属性名可以是 snake_case，变量名不行
export interface Product {
  product_id: number
  sale_status: string
}

export const product: Product = { product_id: 1, sale_status: 'on_sale' }

// expect: @typescript-eslint/naming-convention
export const sale_status = product.sale_status
