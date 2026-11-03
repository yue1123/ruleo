import type { Linter } from 'eslint'

export type Config = Linter.Config
export type Rules = Linter.RulesRecord

export interface Options {
  /** 启用 React 规则 */
  react?: boolean
  /** 启用 Vue 规则 */
  vue?: boolean
  /** 与 oxlint 分工：关闭 ESLint 中已由 oxlint 执行的规则（默认 true） */
  oxlint?: boolean
  /** 额外忽略的 glob */
  ignores?: string[]
}
