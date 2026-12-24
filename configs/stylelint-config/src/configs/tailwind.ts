/**
 * 放行 Tailwind 的写法：官方预设不认识 Tailwind 的 `@` 规则和函数，`@theme`、`@utility`、`--spacing(4)` 都会报错。
 *
 * 不设开关、所有项目都放行：没用 Tailwind 的项目不会写这些 `@` 规则和函数，放行不影响它们。
 * 列表同时包含 v4 和 v3（兼容档用 v3）的写法。
 */

import type { Config } from 'stylelint'

import { VUE_FILES, SCSS_FILES } from '../globs.ts'

/**
 * Tailwind 的 `@` 规则：v4 的指令，加上 v3 的 `@tailwind`、`@screen`、`@config`。
 * 导出给测试用：`test/expectations.test.ts` 要求每个名字在 `test/fixtures/tailwind.css` 里都有写法
 */
export const TAILWIND_AT_RULES: readonly string[] = [
  'tailwind',
  'apply',
  'theme',
  'utility',
  'variant',
  'custom-variant',
  'source',
  'plugin',
  'config',
  'reference',
  'screen',
]

/** 内容里的 `&` 指向使用处的 `@` 规则：`@utility` 里的 `&` 是用了这个类名的元素 */
const TAILWIND_SCOPING_AT_RULES: readonly string[] = ['utility', 'variant', 'custom-variant']

/** Tailwind 的函数（v4 的 `--spacing()`、`--alpha()`，v3 / v4 的 `theme()`），属性值里出现时不检查这个值 */
const TAILWIND_FUNCTION = String.raw`/(?:^|[\s,(])(?:--spacing|--alpha|theme)\(/`

export const tailwindConfig: Config = {
  rules: {
    'at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }],
    // media 是官方预设原有的设置，覆盖时要保留
    'at-rule-prelude-no-invalid': [true, { ignoreAtRules: ['media', ...TAILWIND_AT_RULES] }],
    'declaration-property-value-no-unknown': [
      true,
      { ignoreProperties: { '/.+/': [TAILWIND_FUNCTION] } },
    ],
    'nesting-selector-no-missing-scoping-root': [
      true,
      { ignoreAtRules: TAILWIND_SCOPING_AT_RULES },
    ],
  },
  overrides: [
    {
      // SCSS 那套预设关掉了上面三条核心规则（查未知 @ 规则的换成 scss/ 版本），这里保持关闭，
      // 否则写在顶层的设置会把它们重新打开，SCSS 的 @use、@mixin 都会报错
      files: [...SCSS_FILES, ...VUE_FILES],
      rules: {
        /* eslint-disable unicorn/no-null -- stylelint 关闭规则的写法就是 null */
        'at-rule-no-unknown': null,
        'at-rule-prelude-no-invalid': null,
        'declaration-property-value-no-unknown': null,
        /* eslint-enable unicorn/no-null -- 只放宽上面三行 */
        'scss/at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }],
        // mixin 是 SCSS 预设原有的设置，覆盖时要保留
        'nesting-selector-no-missing-scoping-root': [
          true,
          { ignoreAtRules: ['mixin', ...TAILWIND_SCOPING_AT_RULES] },
        ],
      },
    },
  ],
}
