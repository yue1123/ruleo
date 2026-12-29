/**
 * 本包用到的全部外部模块（插件、预设、解析配置）。
 * 其他文件一律从这里引用，看一眼就知道某条规则来自哪个包；新增插件时也加在这里（本包的 eslint.config.ts 会拦下直接引用）。
 *
 * 另有 `@typescript-eslint/eslint-plugin`（https://github.com/typescript-eslint/typescript-eslint/tree/main/packages/eslint-plugin）
 * 只作为依赖声明、不在代码中引用：它是 eslint-plugin-unused-imports 的可选 peer 依赖，缺了它 TS 文件会被误报。
 */

/**
 * glob 匹配，与 ESLint 匹配 flat config 的 `files` 用的是同一个库
 * @see https://github.com/isaacs/minimatch
 */
export { Minimatch } from 'minimatch'

/**
 * 各运行环境的全局变量（browser、node、es2026 等）
 * @see https://github.com/sindresorhus/globals
 */
export { default as globals } from 'globals'

/**
 * ESLint 核心规则的 recommended 预设
 * @see https://github.com/eslint/eslint/tree/main/packages/js
 */
export { default as configJs } from '@eslint/js'

/**
 * 把 .gitignore 转成 ESLint 的忽略
 * @see https://eslint.org/docs/latest/use/configure/ignore#include-gitignore-files
 */
export { includeIgnoreFile } from 'eslint/config'

/**
 * TypeScript 的解析器、规则和预设（strict 等）
 * @see https://github.com/typescript-eslint/typescript-eslint/tree/main/packages/typescript-eslint
 */
export { default as tseslint } from 'typescript-eslint'

/**
 * Vue 规则
 * @see https://github.com/vuejs/eslint-plugin-vue
 */
export { default as pluginVue } from 'eslint-plugin-vue'

/**
 * JSDoc 注释的检查
 * @see https://github.com/gajus/eslint-plugin-jsdoc
 */
export { default as pluginJsdoc } from 'eslint-plugin-jsdoc'

/**
 * 顶层函数声明、链式调用换行等
 * @see https://github.com/antfu/eslint-plugin-antfu
 */
export { default as pluginAntfu } from 'eslint-plugin-antfu'

/**
 * 关闭 ESLint 中已由 oxlint 执行的规则
 * @see https://github.com/oxc-project/eslint-plugin-oxlint
 */
export { default as pluginOxlint } from 'eslint-plugin-oxlint'

/**
 * Vitest 测试规则
 * @see https://github.com/vitest-dev/eslint-plugin-vitest
 */
export { default as pluginVitest } from '@vitest/eslint-plugin'

/**
 * 各种代码改进规则
 * @see https://github.com/sindresorhus/eslint-plugin-unicorn
 */
export { default as pluginUnicorn } from 'eslint-plugin-unicorn'

/**
 * import 规则，注册为 `import/`（eslint-plugin-import 的替代实现）
 * @see https://github.com/un-ts/eslint-plugin-import-x
 */
export { default as pluginImport } from 'eslint-plugin-import-x'

/**
 * React Hooks 规则（React 官方，含 React Compiler 规则）
 * @see https://github.com/facebook/react/tree/main/packages/eslint-plugin-react-hooks
 */
export { default as pluginReactHooks } from 'eslint-plugin-react-hooks'

/**
 * React 组件规则
 * @see https://github.com/Rel1cx/eslint-react/tree/main/plugins/eslint-plugin
 */
export { default as pluginEslintReact } from '@eslint-react/eslint-plugin'

/**
 * Vue 模板的无障碍（a11y）规则：图片替代文本、表单控件的 label、可点击元素支持键盘等
 * @see https://github.com/vue-a11y/eslint-plugin-vuejs-accessibility
 */
export { default as pluginVueA11y } from 'eslint-plugin-vuejs-accessibility'

/**
 * import / export 排序
 * @see https://github.com/azat-io/eslint-plugin-perfectionist
 */
export { default as pluginPerfectionist } from 'eslint-plugin-perfectionist'

/**
 * 未使用的变量和 import（可自动删除未使用的 import）
 * @see https://github.com/sweepline/eslint-plugin-unused-imports
 */
export { default as pluginUnusedImports } from 'eslint-plugin-unused-imports'

/**
 * TanStack Query 的用法检查：queryKey 漏写依赖、QueryClient 不稳定、对象属性顺序影响类型推断等
 * @see https://github.com/TanStack/query/tree/main/packages/eslint-plugin-query
 */
export { default as pluginTanstackQuery } from '@tanstack/eslint-plugin-query'

/**
 * Vue 官方的 TypeScript 解析配置（create-vue 同款）
 * @see https://github.com/vuejs/eslint-config-typescript
 */
export { vueTsConfigs, defineConfigWithVueTs } from '@vue/eslint-config-typescript'

/**
 * Tailwind CSS 类名检查：加载项目的 CSS 入口，用 Tailwind 自己判断类名是否存在
 * @see https://github.com/schoero/eslint-plugin-better-tailwindcss
 */
export { default as pluginBetterTailwindcss } from 'eslint-plugin-better-tailwindcss'

/**
 * ESLint 指令注释的检查（eslint-disable 必须写原因等）
 * @see https://github.com/eslint-community/eslint-plugin-eslint-comments
 */
export { default as pluginEslintComments } from '@eslint-community/eslint-plugin-eslint-comments'
