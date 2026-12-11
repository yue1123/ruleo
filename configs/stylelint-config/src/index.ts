/**
 * 共享的 stylelint 配置：官方 recommended 系列（CSS / SCSS / Vue / HTML 类文件）+ 放行 Tailwind + 属性顺序 + 本项目的规则。
 * 只管正确性和属性顺序，格式交给 Prettier。
 *
 * 组成（后面的覆盖前面的）：configs/base.ts → configs/tailwind.ts → configs/order.ts → configs/project.ts → 使用方传入的选项。
 * 外部模块都在 modules.ts 里解析成绝对路径，使用方不需要（用 pnpm 时也装不到）这些预设和插件。
 */

import type { Config } from 'stylelint'

import { IGNORE_FILES } from './globs.ts'
import { baseConfig } from './configs/base.ts'
import { orderConfig } from './configs/order.ts'
import { projectConfig } from './configs/project.ts'
import { tailwindConfig } from './configs/tailwind.ts'

export interface DefineConfigOptions {
  /** 追加的忽略文件（glob），加在内置的 `IGNORE_FILES` 后面 */
  ignoreFiles?: string[]
  /** 调整规则，覆盖内置设置：`{ 'order/properties-order': null }` 关闭某条规则 */
  rules?: Config['rules']
  /** 按文件追加的设置，排在内置配置之后 */
  overrides?: Config['overrides']
  /** 追加的预设或配置文件，排在内置配置之后（同名规则以它为准，`rules` 仍然最后生效） */
  extends?: (string | Config)[]
  /** 追加的插件 */
  plugins?: Config['plugins']
}

/**
 * 生成 stylelint 配置。
 *
 * ```js
 * // stylelint.config.ts
 * import { defineConfig } from '@ruleo/stylelint-config'
 *
 * export default defineConfig()
 * ```
 */
export function defineConfig(options: DefineConfigOptions = {}): Config {
  const {
    ignoreFiles = [],
    extends: extraExtends = [],
    plugins = [],
    overrides = [],
    rules = {},
  } = options
  return {
    ignoreFiles: [...IGNORE_FILES, ...ignoreFiles],
    extends: [baseConfig, tailwindConfig, orderConfig, projectConfig, ...extraExtends],
    plugins,
    overrides,
    rules,
  }
}
