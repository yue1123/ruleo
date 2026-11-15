/**
 * 【待确认】现在的基础规则（官方 recommended 系列）与旧版共享配置（@nexus/config-stylelint，手抄的 v14 时代 recommended）
 * 不一致的地方。这里只是记录，不参与配置：目前一律按官方的来。
 *
 * 确认后：要改回旧版行为的，把规则写进 `project.ts`；接受官方行为的，删掉这一条。全部确认完删除本文件和对应测试。
 * `test/legacy-differences.test.ts` 用旧版规则（`test/legacy-config.ts`）和现在的配置逐类文件对比，
 * 保证这里列出的差异不多也不少；升级官方预设后差异变了，测试会失败。
 *
 * 不在这里的取舍（已确认）：格式类规则（旧版的 @stylistic / stylelint-prettier）去掉，交给 Prettier。
 */

/** 文件类型，对应测试里的代表文件 `a.css`、`a.scss`、`a.vue`、`a.html` */
export type FileKind = 'css' | 'html' | 'scss' | 'vue'

export interface LegacyDifference {
  /** 涉及的规则 */
  rules: readonly string[]
  /** 在哪些文件上有差异 */
  files: readonly FileKind[]
  /** 旧版的设置 */
  legacy: string
  /** 现在的设置 */
  current: string
  /** 为什么不一样、改回旧版的影响 */
  note: string
}

export const LEGACY_DIFFERENCES: readonly LegacyDifference[] = [
  {
    // TODO(待确认)
    rules: [
      'annotation-no-unknown',
      'at-rule-no-unknown',
      'comment-no-empty',
      'media-query-no-invalid',
      'no-invalid-position-at-import-rule',
      'scss/at-extend-no-missing-placeholder',
      'scss/at-if-no-null',
      'scss/at-rule-no-unknown',
      'scss/comment-no-empty',
      'scss/declaration-nested-properties-no-divided-groups',
      'scss/dollar-variable-no-missing-interpolation',
      'scss/function-quote-no-quoted-strings-inside',
      'scss/function-unquote-no-unquoted-strings-inside',
      'scss/load-no-partial-leading-underscore',
      'scss/load-partial-extension',
      'scss/no-duplicate-mixins',
      'scss/no-global-function-names',
      'scss/operator-no-newline-after',
      'scss/operator-no-newline-before',
      'scss/operator-no-unspaced',
    ],
    files: ['css', 'html'],
    legacy:
      '所有文件都用 postcss-scss 解析，套 SCSS 规则：核心规则换成 scss/ 版本（如 at-rule-no-unknown 关闭、开 scss/at-rule-no-unknown）',
    current: '.css 和 HTML 类文件用标准 CSS 解析和核心规则，只有 .scss / .vue 用 SCSS',
    note: '.css 里写 SCSS 语法（$变量、@mixin、// 注释）现在会报错；改回旧版则 .css 里的未知 at-rule 等问题查不出来',
  },
  {
    // TODO(待确认)
    rules: [
      'color-no-invalid-hex',
      'function-linear-gradient-no-nonstandard-direction',
      'unit-no-unknown',
    ],
    files: ['css', 'html'],
    legacy: '开启',
    current: '未开启（.scss / .vue 仍开启：recommended-scss 自己加回来了）',
    note: '官方 recommended 改用 declaration-property-value-no-unknown 统一检查属性值，这三条查的问题它都能查到，所以移除',
  },
  {
    // TODO(待确认)
    rules: ['string-no-newline'],
    files: ['css', 'html'],
    legacy: 'true',
    current: "[true, { ignore: ['at-rule-preludes', 'declaration-values'] }]",
    note: 'CSS 规范允许这两处的字符串里用转义换行，官方放宽',
  },
  {
    // TODO(待确认)
    rules: [
      'at-charset-rule-no-invalid',
      'at-rule-descriptor-no-unknown',
      'at-rule-descriptor-value-no-unknown',
      'at-rule-prelude-no-invalid',
      'declaration-property-value-no-unknown',
      'media-feature-name-value-no-unknown',
      'selector-no-invalid',
      'selector-no-unmatchable',
      'value-no-invalid',
    ],
    files: ['css', 'html'],
    legacy: '没有这些规则',
    current: '开启（官方 recommended v15 之后新增；recommended-scss 对 SCSS 关闭了它们）',
    note: '检查 @规则、属性值、选择器是否合法。declaration-property-value-no-unknown 最可能在存量代码里报错（拼错的值、非标准值）',
  },
  {
    // TODO(待确认)
    rules: [
      'at-rule-no-deprecated',
      'declaration-property-value-keyword-no-deprecated',
      'media-type-no-deprecated',
      'nesting-selector-no-missing-scoping-root',
      'no-invalid-position-declaration',
      'property-no-deprecated',
      'selector-no-deprecated',
      'syntax-string-no-invalid',
    ],
    files: ['css', 'html', 'scss', 'vue'],
    legacy: '没有这些规则',
    current:
      '开启（官方 recommended v15 之后新增；SCSS 下 nesting-selector / no-invalid-position-declaration 放行 @mixin）',
    note: '检查已废弃的属性、关键字、选择器（如 clip、word-break: break-word），以及写错位置的声明和 &',
  },
  {
    // TODO(待确认)
    rules: ['no-descending-specificity', 'no-duplicate-selectors'],
    files: ['scss', 'vue'],
    legacy: '开启',
    current: '关闭（recommended-scss 关闭：嵌套展开后的选择器 stylelint 判断不准，误报多）',
    note: '改回开启要准备好处理嵌套写法下的误报',
  },
  {
    // TODO(待确认)
    rules: ['scss/at-rule-no-unknown'],
    files: ['scss', 'vue'],
    legacy: "[true, { ignoreAtRules: ['tailwind'] }]",
    current: 'true',
    note: '旧版放行 Tailwind v3 的 @tailwind。Tailwind v4 改用 @import "tailwindcss"、@theme、@apply、@utility 等，要放行的话列表也要更新',
  },
  {
    // TODO(待确认)
    rules: ['function-no-unknown'],
    files: ['vue'],
    legacy: "[true, { ignoreFunctions: ['v-bind'] }]",
    current: '关闭（.vue 按 SCSS 处理，recommended-scss 关闭了它：SCSS 自定义的函数它不认识）',
    note: '旧版对 .vue 也套了 SCSS 规则，但 vue 配置又把它打开了；现在跟随官方 recommended-vue/scss，.vue 里拼错的函数名查不出来',
  },
]
