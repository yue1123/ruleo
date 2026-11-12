import type { Config } from '../types.ts'

import { pluginImport, pluginUnusedImports } from '../modules.ts'

/**
 * import 规则。
 * 用 eslint-plugin-import-x 实现，但注册为 `import`：
 * - import-x 是 eslint-plugin-import 的替代实现，`import/` 是社区和 oxlint 通用的规则名
 * - eslint-plugin-oxlint 按 `import/*` 关闭重复规则，注册成 `import-x` 会静默失效
 *
 * 未使用的变量和 import 由 eslint-plugin-unused-imports 检查（来自 aa）：它能自动删除未使用的 import，
 * 代替 `no-unused-vars` / `@typescript-eslint/no-unused-vars`（两者在 javascript.ts / typescript.ts 中关闭）
 */
export function imports(): Config[] {
  return [
    {
      name: 'ruleo/imports',
      plugins: { import: pluginImport, 'unused-imports': pluginUnusedImports },
      rules: {
        'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
        'import/export': 'error',
        'import/first': 'error',
        'import/newline-after-import': ['error', { count: 1 }],
        'import/no-duplicates': 'error',
        'import/no-mutable-exports': 'error',
        'import/no-named-default': 'error',
        'import/no-self-import': 'error',
        'import/no-useless-path-segments': 'error',
        'import/no-webpack-loader-syntax': 'error',

        'unused-imports/no-unused-imports': 'warn',
        'unused-imports/no-unused-vars': [
          'warn',
          {
            args: 'after-used',
            argsIgnorePattern: '^_',
            ignoreRestSiblings: true,
            vars: 'all',
            varsIgnorePattern: '^_',
          },
        ],
      },
    },
  ]
}
