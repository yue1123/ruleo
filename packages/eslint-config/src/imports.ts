import type { Config } from './types.ts'
import importPlugin from 'eslint-plugin-import-x'

/**
 * import 规则。
 * 用 eslint-plugin-import-x 实现，但注册为 `import`：
 * - import-x 是 eslint-plugin-import 的替代实现，`import/` 是社区和 oxlint 通用的规则名
 * - eslint-plugin-oxlint 按 `import/*` 关闭重复规则，注册成 `import-x` 会静默失效
 */
export function imports(): Config[] {
  return [
    {
      name: 'ruleo/imports',
      plugins: { import: importPlugin },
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
      },
    },
  ]
}
