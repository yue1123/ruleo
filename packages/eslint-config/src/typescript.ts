import type { Config } from './types.ts'
import tseslint from 'typescript-eslint'
import { GLOB_CJS, GLOB_TS, GLOB_TSX, GLOB_VUE } from './globs.ts'

/**
 * TypeScript 规则：typescript-eslint strict + witheslint 的覆盖项。
 * 与 witheslint 不同：不关闭 strict 中的 `no-explicit-any`（保持 error），any 会让 agent 绕过类型检查。
 * 同样作用于 .vue（假定 `<script lang="ts">`），解析器由 vue.ts 中的 vue-eslint-parser 嵌套调用。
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
        '@typescript-eslint/no-unused-vars': [
          'warn',
          {
            args: 'after-used',
            argsIgnorePattern: '^_',
            ignoreRestSiblings: true,
            vars: 'all',
            varsIgnorePattern: '^_',
          },
        ],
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
      name: 'ruleo/typescript/cjs',
      files: [GLOB_CJS],
      rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
  ]
}
