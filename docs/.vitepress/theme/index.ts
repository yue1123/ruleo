// 沿用默认主题，只覆盖配色和字体（见 style.css）和个别页面的正文宽度（见 wide-pages.css）。VitePress 要求主题入口默认导出

import './style.css'
import './wide-pages.css'

// eslint-disable-next-line no-restricted-syntax -- VitePress 要求主题入口默认导出
export { default } from 'vitepress/theme'
