/**
 * 引用的外部模块（预设、插件、语法）统一在这里定位，用 `@see` 注明源码地址。
 *
 * stylelint 按配置文件所在目录解析 `extends` / `plugins` / `customSyntax` 里的包名。
 * 使用方用 pnpm 时这些包不会提升到项目根目录，写包名会找不到，所以这里一律从本包的位置解析成绝对路径。
 * 被 extends 的预设内部再引用的包名（如 recommended-scss 里的 `stylelint-scss`），stylelint 从那个预设文件的位置解析，
 * 只要它们是本包的依赖就能找到（`stylelint-config-recommended-vue` 的 peer 依赖也要装成本包的依赖）。
 * 每处直接写 `import.meta.resolve('包名')`，不包一层函数：Knip 只认字面量参数，包一层就看不出用了哪些包。
 */

import { fileURLToPath } from 'node:url'

/** @see https://github.com/stylelint/stylelint-config-recommended */
export const RECOMMENDED = fileURLToPath(import.meta.resolve('stylelint-config-recommended'))

/** @see https://github.com/stylelint-scss/stylelint-config-recommended-scss */
export const RECOMMENDED_SCSS = fileURLToPath(
  import.meta.resolve('stylelint-config-recommended-scss'),
)

/**
 * `.vue` 的 `<style>`：在 recommended-scss 的基础上用 postcss-html 解析，并放行 `:deep()`、`v-bind()` 等 Vue 语法。
 * 用 `/scss` 入口，`<style>` 和 `<style lang="scss">` 都能检查
 * @see https://github.com/ota-meshi/stylelint-config-recommended-vue
 */
export const RECOMMENDED_VUE_SCSS = fileURLToPath(
  import.meta.resolve('stylelint-config-recommended-vue/scss'),
)

/**
 * HTML 类文件（`.html`、`.astro`、`.svelte`、`.php`、`.xml` 等）里的 `<style>`：只指定 postcss-html 解析，不带规则
 * @see https://github.com/ota-meshi/stylelint-config-html
 */
export const HTML = fileURLToPath(import.meta.resolve('stylelint-config-html'))

/**
 * SCSS 规则插件。recommended-scss 只在 `.scss` / `.vue` 上加载它；base.ts 再对所有文件注册一次（不开规则），
 * 使用方在顶层 `rules` 里写 `scss/` 规则时，检查 `.css` 不会报 `Unknown rule`
 * @see https://github.com/stylelint-scss/stylelint-scss
 */
export const SCSS_PLUGIN = fileURLToPath(import.meta.resolve('stylelint-scss'))

/** @see https://github.com/hudochenkov/stylelint-order */
export const ORDER_PLUGIN = fileURLToPath(import.meta.resolve('stylelint-order'))
