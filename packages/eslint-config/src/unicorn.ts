import type { Config } from './types.ts'
import unicornPlugin from 'eslint-plugin-unicorn'

/** unicorn recommended + witheslint 的覆盖项（Prettier 模式：关闭与格式化冲突的规则） */
export function unicorn(): Config[] {
  return [
    {
      name: 'ruleo/unicorn',
      plugins: { unicorn: unicornPlugin },
      rules: {
        ...unicornPlugin.configs.recommended.rules,
        'unicorn/consistent-function-scoping': 'off',
        'unicorn/filename-case': [
          'error',
          {
            cases: { kebabCase: true, pascalCase: true, camelCase: true },
            // 用字符串而不是正则字面量：正则无法序列化到 .oxlintrc.json
            ignore: [String.raw`^[A-Z]+\..*$`],
          },
        ],
        'unicorn/import-style': 'off',
        'unicorn/no-abusive-eslint-disable': 'off',
        'unicorn/no-array-reduce': 'off',
        'unicorn/prefer-top-level-await': 'off',
        'unicorn/prevent-abbreviations': 'off',
        // v79 中 prevent-abbreviations 改名为 name-replacements，沿用 witheslint 的关闭意图
        'unicorn/name-replacements': 'off',
        // witheslint 基于 unicorn v64，以下为之后新增、与 JSDoc 惯用写法冲突的注释风格规则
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
