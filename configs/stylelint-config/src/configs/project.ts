/**
 * 本项目自己的约定，排在官方预设和属性顺序之后。
 */

import type { Config } from 'stylelint'

import {
  mediaPrefersReducedMotion,
  ruleName as reducedMotion,
} from '../rules/media-prefers-reduced-motion.ts'

export const projectConfig: Config = {
  plugins: [mediaPrefersReducedMotion],
  rules: {
    // 只提醒、不拦：存量项目里报得多，也不是每个动效都需要关
    [reducedMotion]: [true, { severity: 'warning' }],
    /* eslint-disable unicorn/no-null -- stylelint 关闭规则的写法就是 null */
    // 废弃的属性和值暂时不查：替代写法要求的浏览器版本比兼容档（Chrome 69）高，
    // 如 word-break: break-word 的替代 overflow-wrap: anywhere 要 Chrome 80。浏览器兼容档定下来后再决定
    'declaration-property-value-keyword-no-deprecated': null,
    'property-no-deprecated': null,
    // iconfont 一类图标字体只写自己的字体名，补通用字体族没有意义
    'font-family-no-missing-generic-family-keyword': null,
    // 报的是源码顺序的可读性（先写 `.card a` 再写 `a`），不是 bug；组件样式、BEM 写法里很常见，改起来收益小
    'no-descending-specificity': null,
    /* eslint-enable unicorn/no-null -- 只放宽上面四行 */
    // 官方 SCSS 预设关掉了它，实测嵌套写法下照样查得准，三类文件都开
    'no-duplicate-selectors': true,
    // 只报错不自动修复：修复会把 :-webkit-any() 换成 :is()，要求的浏览器版本更高，提交时自动修复会悄悄改变兼容性
    'selector-no-deprecated': [true, { disableFix: true }],
  },
}
