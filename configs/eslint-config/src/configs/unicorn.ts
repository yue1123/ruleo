import type { Config } from '../types.ts'

import { pluginUnicorn } from '../modules.ts'

/** unicorn recommended + 本包的覆盖项（Prettier 模式：关闭与格式化冲突的规则） */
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
            // 测试目录的通用名字，末尾的下划线过不了命名检查。不写进 ignore：那样目录里的文件名也不查了
            // 选项收正则，生成的类型却没写上 RegExp
            directoryRoots: [/(?:^|\/)__tests__$/ as RegExp & Record<string, unknown>],
          },
        ],
        'unicorn/import-style': 'off',
        'unicorn/no-array-reduce': 'off',
        // 会把 export { x as default } 自动改成 export default，和「只用命名导出」相反；这种写法由 configs/project.ts 拦下，
        // import { default as x } 由 import/no-named-default 检查
        'unicorn/no-named-default': 'off',
        'unicorn/prefer-top-level-await': 'off',
        // 要求改用 ES2023 之后才有的 API（Object.groupBy、Promise.withResolvers、Set 的交并差、Iterator 的方法等）：
        // @ruleo/ts-config 的 lib 是 ES2023，照着改类型检查就报错。lib 升级时，已经支持的从这里去掉
        'unicorn/prefer-array-from-async': 'off',
        'unicorn/prefer-get-or-insert-computed': 'off',
        'unicorn/prefer-group-by': 'off',
        'unicorn/prefer-iterator-helpers': 'off',
        'unicorn/prefer-iterator-to-array': 'off',
        'unicorn/prefer-iterator-to-array-at-end': 'off',
        'unicorn/prefer-iterator-zip': 'off',
        'unicorn/prefer-promise-try': 'off',
        'unicorn/prefer-promise-with-resolvers': 'off',
        'unicorn/prefer-set-methods': 'off',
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
