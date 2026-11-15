/**
 * 旧版共享配置（@nexus/config-stylelint）的基础规则，原样保留，只用于 legacy-differences.test.ts 对比差异。
 * 不含已确认去掉的格式类规则（@stylistic / stylelint-prettier），也不含与现在相同的属性顺序和自定义规则。
 * `src/configs/legacy-differences.ts` 全部确认后，连同本文件一起删除。
 */

/* eslint-disable unicorn/no-null -- 旧版原文：stylelint 用 null 关闭规则 */

import type { Config } from 'stylelint'

import postcssScss from 'postcss-scss'
import { fileURLToPath } from 'node:url'

const POSTCSS_HTML = fileURLToPath(import.meta.resolve('postcss-html'))
const STYLELINT_SCSS = fileURLToPath(import.meta.resolve('stylelint-scss'))

/** 旧版 html.ts 的扩展名 */
const HTML_EXTENSIONS = [
  '.html',
  '.htm',
  '.shtml',
  '.xhtml',
  '.xht',
  '.mdoc',
  '.jsp',
  '.asp',
  '.aspx',
  '.jshtm',
  '.volt',
  '.ejs',
  '.rhtml',
  '.astro',
  '.svelte',
]

/** 旧版 recommended.ts */
const recommended: Config = {
  rules: {
    'annotation-no-unknown': true,
    'at-rule-no-unknown': true,
    'block-no-empty': true,
    'color-no-invalid-hex': true,
    'comment-no-empty': true,
    'custom-property-no-missing-var-function': true,
    'declaration-block-no-duplicate-custom-properties': true,
    'declaration-block-no-duplicate-properties': [
      true,
      {
        ignore: ['consecutive-duplicates-with-different-syntaxes'],
      },
    ],
    'declaration-block-no-shorthand-property-overrides': true,
    'font-family-no-duplicate-names': true,
    'font-family-no-missing-generic-family-keyword': true,
    'function-calc-no-unspaced-operator': true,
    'function-linear-gradient-no-nonstandard-direction': true,
    'function-no-unknown': true,
    'keyframe-block-no-duplicate-selectors': true,
    'keyframe-declaration-no-important': true,
    'media-feature-name-no-unknown': true,
    'media-query-no-invalid': true,
    'named-grid-areas-no-invalid': true,
    'no-descending-specificity': true,
    'no-duplicate-at-import-rules': true,
    'no-duplicate-selectors': true,
    'no-empty-source': true,
    'no-invalid-double-slash-comments': true,
    'no-invalid-position-at-import-rule': true,
    'no-irregular-whitespace': true,
    'property-no-unknown': true,
    'selector-anb-no-unmatchable': true,
    'selector-pseudo-class-no-unknown': true,
    'selector-pseudo-element-no-unknown': true,
    'selector-type-no-unknown': [
      true,
      {
        ignore: ['custom-elements'],
      },
    ],
    'string-no-newline': true,
    'unit-no-unknown': true,
  },
}

/** 旧版 scss.ts：对所有文件生效 */
const scss: Config = {
  customSyntax: postcssScss,
  plugins: [STYLELINT_SCSS],
  rules: {
    'annotation-no-unknown': null,
    'at-rule-no-unknown': null,
    'comment-no-empty': null,
    'function-no-unknown': null,
    'media-query-no-invalid': null,
    'no-invalid-position-at-import-rule': [
      true,
      {
        ignoreAtRules: ['use', 'forward'],
      },
    ],
    'scss/at-extend-no-missing-placeholder': true,
    'scss/at-if-no-null': true,
    'scss/at-rule-no-unknown': [
      true,
      {
        ignoreAtRules: ['tailwind'],
      },
    ],
    'scss/comment-no-empty': true,
    'scss/declaration-nested-properties-no-divided-groups': true,
    'scss/dollar-variable-no-missing-interpolation': true,
    'scss/function-quote-no-quoted-strings-inside': true,
    'scss/function-unquote-no-unquoted-strings-inside': true,
    'scss/load-no-partial-leading-underscore': true,
    'scss/load-partial-extension': 'never',
    'scss/no-duplicate-mixins': true,
    'scss/no-global-function-names': true,
    'scss/operator-no-newline-after': true,
    'scss/operator-no-newline-before': true,
    'scss/operator-no-unspaced': true,
  },
}

/** 旧版 html.ts + vue.ts */
const markup: Config = {
  overrides: [
    {
      files: HTML_EXTENSIONS.flatMap((extension) => [`*${extension}`, `**/*${extension}`]),
      customSyntax: POSTCSS_HTML,
    },
    {
      files: ['*.vue', '**/*.vue'],
      customSyntax: POSTCSS_HTML,
      rules: {
        'function-no-unknown': [
          true,
          {
            ignoreFunctions: ['v-bind'],
          },
        ],
        'selector-pseudo-class-no-unknown': [
          true,
          {
            ignorePseudoClasses: ['deep', 'global', 'slotted'],
          },
        ],
        'selector-pseudo-element-no-unknown': [
          true,
          {
            ignorePseudoElements: ['v-deep', 'v-global', 'v-slotted'],
          },
        ],
      },
    },
  ],
}

/** 旧版 factory.ts 的组合顺序（去掉格式类规则和属性顺序） */
export const legacyConfig: Config = {
  extends: [recommended, scss, markup],
}
