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
