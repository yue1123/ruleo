import type { Rules, Config } from '../types.ts'

import { pluginCustomRules } from '../rules/index.ts'
import { GLOB_VUE, GLOB_VUE_PAGES, GLOB_COMPONENTS } from '../globs.ts'
import { pluginVue, vueTsConfigs, defineConfigWithVueTs } from '../modules.ts'

/**
 * Vue 规则：eslint-plugin-vue flat/recommended + 本包的覆盖项（Prettier 模式）。
 *
 * - `.vue` 的解析交给 Vue 官方的 @vue/eslint-config-typescript（create-vue 同款），见 withVueTs()
 * - flat/recommended 中的规则段没有限定 files，这里统一收拢到 `**\/*.vue`，避免作用到 .ts/.tsx
 * - `<script>` 层面的部分 vue 规则 oxlint 原生支持，会被 oxlint 接管；模板规则只能由 ESLint 执行
 */
export function vue(): Config[] {
  return withVueTs([
    {
      // 标记位：defineConfigWithVueTs 会在这里插入 Vue + TS 的解析设置。
      // 用 base（只有解析器、没有规则），TS 规则仍由 configs/typescript.ts 统一定义
      name: 'ruleo/vue/ts-setup',
      files: [GLOB_VUE],
      extends: [vueTsConfigs.base],
    } as Config,
    {
      name: 'ruleo/vue/rules',
      files: [GLOB_VUE],
      rules: {
        ...recommendedRules(),

        // 覆盖 @vue/eslint-config-typescript 设置的 block-lang（它只允许 script lang="ts"）
        'vue/block-lang': [
          'error',
          { script: { lang: ['ts', 'tsx'] }, style: { lang: ['scss', 'css'] } },
        ],
        'vue/no-required-prop-with-default': ['error', { autofix: true }],

        'vue/block-order': ['error', { order: ['script', 'template', 'style'] }],
        'vue/component-name-in-template-casing': ['error', 'PascalCase'],
        'vue/component-options-name-casing': ['error', 'PascalCase'],
        'vue/custom-event-name-casing': ['error', 'camelCase'],
        'vue/define-macros-order': [
          'error',
          {
            order: ['defineOptions', 'defineProps', 'defineEmits', 'defineModel', 'defineSlots'],
            defineExposeLast: true,
          },
        ],
        'vue/dot-notation': ['error', { allowKeywords: true }],
        'vue/eqeqeq': ['error', 'smart'],
        'vue/multi-word-component-names': 'off',
        'vue/no-dupe-keys': 'off',
        'vue/no-empty-pattern': 'error',
        'vue/no-irregular-whitespace': 'error',
        'vue/no-loss-of-precision': 'error',
        'vue/no-restricted-syntax': [
          'error',
          'DebuggerStatement',
          'LabeledStatement',
          'WithStatement',
        ],
        'vue/no-restricted-v-bind': ['error', '/^v-/'],
        'vue/no-setup-props-reactivity-loss': 'off',
        'vue/no-sparse-arrays': 'error',
        'vue/no-unused-refs': 'error',
        'vue/no-useless-v-bind': 'error',
        'vue/no-v-html': 'off',
        'vue/object-shorthand': [
          'error',
          'always',
          { avoidQuotes: true, ignoreConstructors: false },
        ],
        'vue/padding-line-between-blocks': ['error', 'always'],
        'vue/prefer-separate-static-class': 'error',
        'vue/prefer-template': 'error',
        'vue/prop-name-casing': ['error', 'camelCase'],
        'vue/require-default-prop': 'off',
        'vue/require-prop-types': 'off',

        // 以下来自 aa
        'vue/component-api-style': ['error', ['script-setup', 'composition']],
        'vue/define-emits-declaration': ['error', 'type-literal'],
        'vue/define-props-declaration': ['error', 'type-based'],
        'vue/html-comment-content-newline': ['error', { singleline: 'never', multiline: 'always' }],
        'vue/html-comment-content-spacing': ['error', 'always', { exceptions: ['-'] }],
        'vue/no-multiple-objects-in-class': 'warn',
        'vue/no-template-target-blank': [
          'error',
          { allowReferrer: true, enforceDynamicLinks: 'always' },
        ],
        // vue-router 全局注册了 RouterLink / RouterView，模板里直接用，不用 import
        'vue/no-undef-components': [
          'error',
          { ignorePatterns: ['^(RouterLink|RouterView|router-link|router-view)$'] },
        ],
        'vue/no-undef-properties': 'error',
        'vue/no-unused-emit-declarations': 'error',
        'vue/no-use-v-else-with-v-for': 'error',
        'vue/no-useless-mustaches': [
          'error',
          { ignoreIncludesComment: true, ignoreStringEscape: true },
        ],
        'vue/prefer-define-options': 'error',
        'vue/prefer-true-attribute-shorthand': 'warn',
        'vue/require-macro-variable-name': [
          'error',
          {
            defineProps: 'props',
            defineEmits: 'emits',
            defineSlots: 'slots',
            useSlots: 'slots',
            useAttrs: 'attrs',
          },
        ],
        'vue/require-prop-comment': ['warn', { type: 'JSDoc' }],
        'vue/require-typed-ref': 'warn',
        'vue/v-for-delimiter-style': ['error', 'in'],

        ...formattingRulesOff(),
      },
    },
    {
      // 约定式路由（vue-router 5）：父路由文件里必须有 <RouterView>
      name: 'ruleo/vue/pages',
      files: [GLOB_VUE_PAGES],
      ignores: [GLOB_COMPONENTS],
      plugins: { ruleo: pluginCustomRules },
      rules: {
        'ruleo/router-view-in-parent-route': 'error',
      },
    },
  ])
}

/** flat/recommended 中所有段的规则合并成一份（原配置的规则段没有 files，不能直接展开） */
function recommendedRules(): Rules {
  return Object.assign({}, ...pluginVue.configs['flat/recommended'].map((config) => config.rules))
}

/** 格式类规则交给 Prettier */
function formattingRulesOff(): Rules {
  const rules = [
    'array-bracket-newline',
    'array-bracket-spacing',
    'array-element-newline',
    'arrow-spacing',
    'block-spacing',
    'block-tag-newline',
    'brace-style',
    'comma-dangle',
    'comma-spacing',
    'comma-style',
    'dot-location',
    'func-call-spacing',
    'html-closing-bracket-newline',
    'html-closing-bracket-spacing',
    'html-end-tags',
    'html-indent',
    'html-quotes',
    'html-self-closing',
    'key-spacing',
    'keyword-spacing',
    'max-attributes-per-line',
    'max-len',
    'multiline-html-element-content-newline',
    'multiline-ternary',
    'mustache-interpolation-spacing',
    'no-extra-parens',
    'no-multi-spaces',
    'no-spaces-around-equal-signs-in-attribute',
    'object-curly-newline',
    'object-curly-spacing',
    'object-property-newline',
    'operator-linebreak',
    'quote-props',
    'script-indent',
    'singleline-html-element-content-newline',
    'space-in-parens',
    'space-infix-ops',
    'space-unary-ops',
    'template-curly-spacing',
  ]
  return Object.fromEntries(rules.map((rule) => [`vue/${rule}`, 'off']))
}

/**
 * 用 @vue/eslint-config-typescript 处理 Vue 这几段配置，它会：
 * - 按 `<script lang>` 选择解析器（ts → typescript-eslint，js → espree），模板中允许 TS 语法
 * - 启用 `vue/block-lang`，`.vue` 的 `<script>` 必须写 `lang="ts"`
 * - 在 tseslint 配置之后重新应用 eslint-plugin-vue 的 flat/base，避免 .vue 的解析器被覆盖
 *
 * 注意：只包住 Vue 自己的配置，不要包整份配置。
 * 它会把配置里出现的 `@typescript-eslint/consistent-type-imports` 等规则视为需要类型信息，
 * 进而对所有 .ts 开启 projectService（类型感知解析）：lint 变慢，且不在 tsconfig 中的文件会解析失败。
 */
function withVueTs(configs: Config[]): Config[] {
  return defineConfigWithVueTs(...(configs as Parameters<typeof defineConfigWithVueTs>)) as Config[]
}
