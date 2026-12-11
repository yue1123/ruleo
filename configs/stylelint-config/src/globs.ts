/** SCSS 文件：按 postcss-scss 解析，启用官方 SCSS 预设 */
export const SCSS_FILES: readonly string[] = ['*.scss', '**/*.scss']

/** Vue 单文件组件：官方 Vue 预设按 SCSS 规则检查 `<style>` */
export const VUE_FILES: readonly string[] = ['*.vue', '**/*.vue']

/**
 * 默认忽略的文件：构建产物，以及 `stylelint "**\/*"` 这类宽泛的 glob 会带上的非样式文件
 * （stylelint 会把它们当 CSS 解析而报一堆语法错误）。node_modules 由 stylelint 自己忽略。
 */
export const IGNORE_FILES: readonly string[] = [
  '**/dist/**',
  '**/coverage/**',
  '**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}',
  '**/*.{json,jsonc,json5}',
  '**/*.{md,mdx}',
  '**/*.{yml,yaml}',
  '**/*.{ico,svg,jpg,jpeg,png,gif,webp,avif}',
]
