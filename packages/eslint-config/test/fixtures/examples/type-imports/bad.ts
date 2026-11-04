// expect: import/consistent-type-specifier-style, @typescript-eslint/no-import-type-side-effects
import { type ReactNode } from 'react'

export interface Props {
  children: ReactNode
}
