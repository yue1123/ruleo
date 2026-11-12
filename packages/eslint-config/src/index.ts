import type { Config, Options } from './types.ts'

import { vue } from './frameworks/vue.ts'
import { GLOB_IGNORES } from './globs.ts'
import { antfu } from './configs/antfu.ts'
import { jsdoc } from './configs/jsdoc.ts'
import { tests } from './configs/tests.ts'
import { pluginOxlint } from './modules.ts'
import { react } from './frameworks/react.ts'
import { imports } from './configs/imports.ts'
import { project } from './configs/project.ts'
import { sorting } from './configs/sorting.ts'
import { unicorn } from './configs/unicorn.ts'
import { comments } from './configs/comments.ts'
import { disables } from './configs/disables.ts'
import { resolveOxlintConfig } from './oxlint.ts'
import { javascript } from './configs/javascript.ts'
import { typescript } from './configs/typescript.ts'

export type { Config, Options } from './types.ts'
export { findOxlintConfig, toEslintRuleNames, OXLINT_CONFIG_PATH } from './oxlint.ts'

/**
 * 生成 ESLint flat config。
 *
 * ESLint 为主、oxlint 为辅：
 * - 规则在这里定义，ESLint 按这份配置执行
 * - oxlint 按使用方根目录的 .oxlintrc.json（extends 本包的 oxlintrc.json）先跑一批规则（快速反馈）
 * - 开启 `oxlint` 时在末尾关掉 ESLint 里已由 oxlint 执行的规则，避免重复
 */
export function defineConfig(options: Options, ...userConfigs: Config[]): Config[] {
  const {
    tsconfigRootDir,
    react: enableReact = false,
    vue: enableVue = false,
    oxlint: withOxlint = true,
    ignores = [],
  } = options

  const configs: Config[] = [
    { name: 'ruleo/ignores', ignores: [...GLOB_IGNORES, ...ignores] },
    // 显式指定 tsconfigRootDir，避免 typescript-eslint 在多包同进程时推断失败（见 Options.tsconfigRootDir）
    { name: 'ruleo/tsconfig-root-dir', languageOptions: { parserOptions: { tsconfigRootDir } } },
    ...javascript(),
    ...comments(),
    ...typescript(),
    ...unicorn(),
    ...imports(),
    ...jsdoc(),
    ...sorting(),
    ...antfu(),
    ...tests(),
    ...(enableReact ? react() : []),
    ...(enableVue ? vue() : []),
    ...project(),
    ...disables(),
    ...userConfigs,
  ]

  if (withOxlint !== false) {
    configs.push(
      ...pluginOxlint.buildFromOxlintConfigFile(resolveOxlintConfig(withOxlint, tsconfigRootDir)),
    )
  }
  return configs
}
