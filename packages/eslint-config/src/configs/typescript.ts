import type { Config } from '../types.ts'

import { tseslint } from '../modules.ts'
import { GLOB_TS, GLOB_CJS, GLOB_TSX, GLOB_VUE } from '../globs.ts'

/**
 * TypeScript 规则：typescript-eslint strict + witheslint 的覆盖项。
 * 与 witheslint 不同：不关闭 strict 中的 `no-explicit-any`（保持 error），any 会让 agent 绕过类型检查。
 * 同样作用于 .vue（假定 `<script lang="ts">`），解析器由 frameworks/vue.ts 中的 vue-eslint-parser 嵌套调用。
 * 保留 `@typescript-eslint/` 原始前缀，方便 agent 查文档、oxlint 对齐规则名。
 */
export function typescript(): Config[] {
  return [
    ...tseslint.configs.strict.map((config) => ({
      ...config,
      name: `ruleo/typescript/${config.name ?? 'strict'}`,
      files: [GLOB_TS, GLOB_TSX, GLOB_VUE],
    })),
    {
      name: 'ruleo/typescript/rules',
      files: [GLOB_TS, GLOB_TSX, GLOB_VUE],
      rules: {
        // no-undef、no-redeclare、no-unused-vars 等核心规则已由 strict 预设关闭，这里只补 strict 没关的
        'no-use-before-define': 'off',

        '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': 'allow-with-description' }],
        '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
        '@typescript-eslint/consistent-type-imports': [
          'error',
          {
            disallowTypeAnnotations: false,
            fixStyle: 'separate-type-imports',
            prefer: 'type-imports',
          },
        ],
        '@typescript-eslint/method-signature-style': ['error', 'property'],
        '@typescript-eslint/no-dupe-class-members': 'error',
        '@typescript-eslint/no-dynamic-delete': 'off',
        '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'always' }],
        '@typescript-eslint/no-extraneous-class': 'off',
        '@typescript-eslint/no-import-type-side-effects': 'error',
        '@typescript-eslint/no-invalid-void-type': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/no-redeclare': 'error',
        '@typescript-eslint/no-unused-expressions': [
          'error',
          { allowShortCircuit: true, allowTernary: true },
        ],
        // 由 unused-imports/no-unused-vars 代替（见 imports.ts，与 aa 一致）
        '@typescript-eslint/no-unused-vars': 'off',
        '@typescript-eslint/no-use-before-define': [
          'error',
          { classes: false, functions: false, variables: true },
        ],
        '@typescript-eslint/no-useless-constructor': 'off',
        '@typescript-eslint/triple-slash-reference': 'off',
        '@typescript-eslint/unified-signatures': 'off',
      },
    },
    {
      // 来自 aa：命名规范。只作用于 .ts / .tsx，不含 .vue：这条规则要求 TS 解析器，
      // 而 .vue 按 <script lang> 选择解析器，没写 lang="ts" 时会让整个文件 lint 崩溃（vue/block-lang 的提示也看不到）。
      // aa 对 .vue 一律用 TS 解析器，所以没有这个问题
      name: 'ruleo/typescript/naming-convention',
      files: [GLOB_TS, GLOB_TSX],
      rules: {
        '@typescript-eslint/naming-convention': [
          'error',
          {
            selector: [
              'accessor',
              'classMethod',
              'classProperty',
              'typeMethod',
              'typeProperty',
              'objectLiteralMethod',
              'objectLiteralProperty',
            ],
            // eslint-disable-next-line unicorn/no-null -- naming-convention 规定用 null 表示「不检查格式」
            format: null,
            modifiers: ['requiresQuotes'],
          },
          {
            selector: 'default',
            format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
            leadingUnderscore: 'forbid',
            trailingUnderscore: 'forbid',
          },
          { selector: 'import', format: ['camelCase', 'PascalCase'], leadingUnderscore: 'allow' },
          {
            selector: 'variable',
            format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
            leadingUnderscore: 'allow',
          },
          { selector: 'function', format: ['camelCase', 'PascalCase'] },
          { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
          { selector: 'enum', format: ['PascalCase'] },
          { selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
          { selector: 'class', format: ['PascalCase'] },
          { selector: 'typeLike', format: ['PascalCase'] },
        ],
      },
    },
    {
      name: 'ruleo/typescript/cjs',
      files: [GLOB_CJS],
      rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
  ]
}
