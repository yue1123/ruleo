import type { Config, Options } from './types.ts'

import { vue } from './frameworks/vue.ts'
import { GLOB_IGNORES } from './globs.ts'
import { antfu } from './configs/antfu.ts'
import { gitignore } from './gitignore.ts'
import { jsdoc } from './configs/jsdoc.ts'
import { tests } from './configs/tests.ts'
import { query } from './frameworks/query.ts'
import { react } from './frameworks/react.ts'
import { imports } from './configs/imports.ts'
import { project } from './configs/project.ts'
import { sorting } from './configs/sorting.ts'
import { unicorn } from './configs/unicorn.ts'
import { comments } from './configs/comments.ts'
import { disables } from './configs/disables.ts'
import { tailwind } from './frameworks/tailwind.ts'
import { javascript } from './configs/javascript.ts'
import { typescript } from './configs/typescript.ts'
import { pluginVue, pluginOxlint } from './modules.ts'
import {
  oxlintDirectives,
  anchorOxlintGlobs,
  equivalentRulesOff,
  resolveOxlintConfig,
} from './oxlint.ts'

export type { Config, Options, TailwindOptions } from './types.ts'
export { findOxlintConfig, OXLINT_CONFIG_PATH } from './oxlint.ts'

/**
 * 生成 ESLint flat config。
 *
 * ESLint 为主、oxlint 为辅：
 * - 规则在这里定义，ESLint 按这份配置执行
 * - oxlint 按使用方根目录的 .oxlintrc.json（extends 本包的 oxlintrc.json）先跑一批规则（快速反馈）
 * - 开启 `oxlint` 时在末尾关掉 ESLint 里已由 oxlint 执行的规则，避免重复；
 *   压掉这些规则的 eslint-disable 注释不报「未使用」（见 oxlintDirectives）
 */
export function defineConfig(options: Options, ...userConfigs: Config[]): Config[] {
  const {
    tsconfigRootDir,
    react: enableReact = false,
    vue: enableVue = false,
    tailwind: tailwindOptions,
    tanstackQuery: enableQuery = false,
    oxlint: withOxlint = true,
    requireImportExtensions = [],
    ignores = [],
  } = options

  const oxlintConfigPath =
    withOxlint === false ? undefined : resolveOxlintConfig(withOxlint, tsconfigRootDir)
  const oxlintConfigs: Config[] = oxlintConfigPath
    ? anchorOxlintGlobs(
        pluginOxlint.buildFromOxlintConfigFile(oxlintConfigPath),
        oxlintConfigPath,
        tsconfigRootDir,
      )
    : []

  return [
    // 排在本包的忽略之前：.gitignore 里的 `!` 只放行它自己忽略的，放行不了 dist 等默认忽略的
    ...gitignore(tsconfigRootDir),
    { name: 'ruleo/ignores', ignores: [...GLOB_IGNORES, ...ignores] },
    // 显式指定 tsconfigRootDir，避免 typescript-eslint 在多包同进程时推断失败（见 Options.tsconfigRootDir）
    { name: 'ruleo/tsconfig-root-dir', languageOptions: { parserOptions: { tsconfigRootDir } } },
    ...javascript(),
    ...comments(),
    ...typescript(),
    ...unicorn(),
    ...imports(requireImportExtensions),
    ...jsdoc(),
    ...sorting(),
    ...antfu(),
    ...tests(),
    ...(enableReact ? react() : []),
    ...(enableVue ? vue(tsconfigRootDir) : []),
    ...(tailwindOptions ? tailwind(tailwindOptions, tsconfigRootDir) : []),
    ...(enableQuery ? query() : []),
    ...project(),
    ...disables(),
    // 排在使用方配置之前：使用方给同类文件设置自己的 processor 时，以使用方的为准
    ...oxlintDirectives(oxlintConfigs, {
      tsconfigRootDir,
      vueProcessor: enableVue ? pluginVue.processors.vue : undefined,
    }),
    ...userConfigs,
    ...oxlintConfigs,
    ...equivalentRulesOff(oxlintConfigs),
  ]
}
