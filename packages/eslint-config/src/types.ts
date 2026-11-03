import type { Linter } from 'eslint'

export type Config = Linter.Config
export type Rules = Linter.RulesRecord

export interface Options {
  /**
   * 本包的根目录，传 `import.meta.dirname`。
   *
   * typescript-eslint 没拿到这个值时，会根据「从哪个 eslint.config.ts 加载」来推断；
   * 编辑器的 ESLint 扩展在同一个进程里加载多个包的配置，推断出多个候选目录就会报
   * "No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present"。
   * 所以设为必填，由每个包显式传入。
   */
  tsconfigRootDir: string
  /** 启用 React 规则 */
  react?: boolean
  /** 启用 Vue 规则 */
  vue?: boolean
  /** 与 oxlint 分工：关闭 ESLint 中已由 oxlint 执行的规则（默认 true） */
  oxlint?: boolean
  /** 额外忽略的 glob */
  ignores?: string[]
}
