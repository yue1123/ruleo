import type { Config, Options } from './types.ts'
import oxlint from 'eslint-plugin-oxlint'
import { disables } from './disables.ts'
import { GLOB_IGNORES } from './globs.ts'
import { imports } from './imports.ts'
import { javascript } from './javascript.ts'
import { jsdoc } from './jsdoc.ts'
import { OXLINT_CONFIG_PATH, oxlintOverlapOff } from './oxlint.ts'
import { project } from './project.ts'
import { react } from './react.ts'
import { sorting } from './sorting.ts'
import { typescript } from './typescript.ts'
import { unicorn } from './unicorn.ts'
import { vue } from './vue.ts'

export type { OxlintConfigFile } from './oxlint.ts'
export type { Config, Options } from './types.ts'
export {
  OXLINT_CONFIG_PATH,
  readOxlintConfig,
  readOxlintEnabledRules,
  toEslintRuleNames,
} from './oxlint.ts'

/**
 * 生成 ESLint flat config。
 *
 * 这里是 lint 规则的唯一来源：
 * - oxlint 能跑的规则 → 通过 `pnpm lint:sync` 生成到 .oxlintrc.json，由 oxlint 执行
 * - oxlint 不支持的规则 → 留在 ESLint 执行
 * - `oxlint: true` 时在末尾关掉 ESLint 里已由 oxlint 执行的规则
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
    ...typescript(),
    ...unicorn(),
    ...imports(),
    ...jsdoc(),
    ...sorting(),
    ...(enableReact ? react() : []),
    ...(enableVue ? vue() : []),
    ...project(),
    ...disables(),
    ...userConfigs,
  ]

  if (withOxlint) {
    configs.push(...oxlint.buildFromOxlintConfigFile(OXLINT_CONFIG_PATH), oxlintOverlapOff())
  }
  return configs
}
