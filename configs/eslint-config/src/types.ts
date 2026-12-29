import type { Linter } from 'eslint'

import type { RuleOptions } from './generated/rule-options.d.ts'

/**
 * 规则表：本包加载的插件里的规则有名字补全和选项类型检查（类型由 scripts/typegen.ts 生成），
 * 其他规则名（使用方自己加的插件）仍然允许。
 */
export type Rules = RuleOptions & Partial<Linter.RulesRecord>

/** ESLint flat config，`rules` 带类型 */
export type Config = Omit<Linter.Config, 'rules'> & { rules?: Rules }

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
  /** 启用 Tailwind CSS 类名检查：热区类名写错、拼接的类名、重复的类名等（需要项目装了 tailwindcss v4） */
  tailwind?: TailwindOptions
  /** 启用 TanStack Query 的用法检查（`@tanstack/vue-query` / `@tanstack/react-query`）：queryKey 漏写依赖、QueryClient 不稳定等 */
  tanstackQuery?: boolean
  /**
   * 与 oxlint 分工：关闭 ESLint 中已由 oxlint 执行的规则（默认 true）。
   * - `true`：从 `tsconfigRootDir` 逐级向上找最近的 .oxlintrc.json（和 oxlint 找配置的方式一致），找不到时报错
   * - 字符串：oxlint 配置文件的路径（相对 `tsconfigRootDir`），配置不叫 .oxlintrc.json 时用
   * - `false`：不使用 oxlint，所有规则由 ESLint 执行
   */
  oxlint?: boolean | string
  /**
   * 由 Node 直接运行的其他文件（glob，相对 eslint.config 所在目录），如 Node 类型擦除直接运行的包的 `['src/**', 'test/**']`。
   * 和内置的配置文件、`scripts/`、`.cjs` 一样，要求相对导入写明后缀（`import/extensions`）。
   */
  requireImportExtensions?: string[]
  /** 额外忽略的 glob（.gitignore 忽略的已经默认忽略）；`!` 开头的放行 .gitignore 和本包默认忽略的 */
  ignores?: string[]
}

export interface TailwindOptions {
  /**
   * 引入 Tailwind 的 CSS 文件（写了 `@import 'tailwindcss'` 的那个），相对 `tsconfigRootDir`，如 `'src/style.css'`。
   * 热区类名（`hit-*`，来自 `@ruleo/tailwind-utilities`）对不对，由 Tailwind 按这个文件判断。
   */
  entryPoint: string
}
