/**
 * 基础规则：直接继承官方 recommended 系列，只管「写错了」的问题，不管格式（格式交给 Prettier）。
 *
 * 按扩展名指定语法和规则，不再像旧版那样对所有文件都用 SCSS 语法：
 * - `.css`：标准 CSS 解析 + stylelint-config-recommended
 * - `.scss`：postcss-scss + stylelint-config-recommended-scss
 * - `.vue`：postcss-html + recommended-scss + Vue 语法放行（`<style>` 和 `<style lang="scss">` 都能检查）
 * - HTML 类文件（`.html`、`.astro`、`.svelte`、`.php`、`.xml` 等）：postcss-html + stylelint-config-recommended
 *
 * 与旧版共享配置不一致的地方没有改回去，记录在 `legacy-differences.ts`，待确认。
 */

import type { Config } from 'stylelint'

import {
  HTML,
  RECOMMENDED,
  SCSS_PLUGIN,
  RECOMMENDED_SCSS,
  RECOMMENDED_VUE_SCSS,
} from '../modules.ts'

export const baseConfig: Config = {
  extends: [RECOMMENDED, HTML, RECOMMENDED_VUE_SCSS],
  // 只注册、不开规则：使用方在顶层 rules 里写 scss/ 规则时，.css 文件也认得这些规则名
  plugins: [SCSS_PLUGIN],
  overrides: [
    {
      files: ['*.scss', '**/*.scss'],
      extends: [RECOMMENDED_SCSS],
    },
  ],
}
