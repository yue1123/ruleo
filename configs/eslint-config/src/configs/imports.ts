import type { Config } from '../types.ts'

import { GLOB_NODE } from '../globs.ts'
import { pluginImport, pluginUnusedImports } from '../modules.ts'

/**
 * import 规则。
 * 用 eslint-plugin-import-x 实现，但注册为 `import`：
 * - import-x 是 eslint-plugin-import 的替代实现，`import/` 是社区和 oxlint 通用的规则名
 * - eslint-plugin-oxlint 按 `import/*` 关闭重复规则，注册成 `import-x` 会静默失效
 *
 * 未使用的变量和 import 由 eslint-plugin-unused-imports 检查（来自 aa）：它能自动删除未使用的 import，
 * 代替 `no-unused-vars` / `@typescript-eslint/no-unused-vars`（两者在 javascript.ts / typescript.ts 中关闭）
 *
 * 由 Node 直接运行的文件（配置文件、scripts/、CJS，以及 `requireImportExtensions` 指定的文件）要求相对导入写明后缀：
 * Node 的 ESM 不补后缀，`import './utils'` 在打包工具里能用，交给 Node 运行时找不到模块。
 * 写 `.ts` 后缀要 tsconfig 开 `allowImportingTsExtensions`（@ruleo/ts-config 的 node.json 已开启），
 * Vite、VitePress、jiti 加载配置文件时也认 `.ts` 后缀。`import type` 运行时会被擦除，不检查。
 * @param nodeFiles 使用方额外指定的、由 Node 直接运行的文件
 */
export function imports(nodeFiles: string[] = []): Config[] {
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
    {
      name: 'ruleo/imports/node-extensions',
      files: [...GLOB_NODE, ...nodeFiles],
      rules: { 'import/extensions': ['error', 'always', { ignorePackages: true }] },
    },
  ]
}
