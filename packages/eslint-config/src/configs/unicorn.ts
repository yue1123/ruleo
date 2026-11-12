import type { Config } from '../types.ts'

import { pluginUnicorn } from '../modules.ts'

/** unicorn recommended + witheslint 的覆盖项（Prettier 模式：关闭与格式化冲突的规则） */
export function unicorn(): Config[] {
  return [
    {
      name: 'ruleo/unicorn',
      plugins: { unicorn: pluginUnicorn },
      rules: {
        ...pluginUnicorn.configs.recommended.rules,
        'unicorn/consistent-function-scoping': 'off',
        'unicorn/name-replacements': [
          'error',
          {
            // props：vue/require-macro-variable-name 要求 defineProps 的结果叫 props，React 也惯用 XxxProps
            replacements: { props: false },
            // typescript-eslint 规定的选项名
            allowList: { tsconfigRootDir: true },
          },
        ],
        'unicorn/filename-case': [
          'error',
          {
            cases: { kebabCase: true, pascalCase: true, camelCase: true },
            ignore: [String.raw`^[A-Z]+\..*$`],
          },
        ],
        'unicorn/import-style': 'off',
        'unicorn/no-array-reduce': 'off',
        'unicorn/prefer-top-level-await': 'off',
        'unicorn/single-line-block-comment-style': 'off',
        'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
        // 交给 Prettier
        'unicorn/template-indent': 'off',
        'unicorn/empty-brace-spaces': 'off',
        'unicorn/no-nested-ternary': 'off',
        'unicorn/number-literal-case': 'off',
      },
    },
  ]
}
