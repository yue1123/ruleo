/**
 * fileRoutes 的选项：直接沿用 vue-router 约定式路由插件的选项类型，不另起一套。
 */

import type VueRouter from 'vue-router/vite'

export type FileRoutesOptions = NonNullable<Parameters<typeof VueRouter>[0]>

export const PLUGIN_NAME = 'ruleo:file-routes'

/** vue-router 生成路由表的虚拟模块的 id（插件里的 asVirtualId：前面加 \0） */
export const AUTO_ROUTES_ID = /^\0vue-router\/auto-routes$/

/**
 * 约定式路由的默认值，和 @ruleo/depcruise-config、@ruleo/eslint-config 的页面约定一致：
 * 页面在 src/pages/（插件自己的默认值），页面旁边的 components/ 不生成路由
 */
export const FILE_ROUTES_DEFAULTS = {
  exclude: ['**/components/**'],
  // 官方迁移指南推荐的位置：在 src/ 里，tsconfig 不用另外 include
  dts: 'src/route-map.d.ts',
  // 只影响实验中的新路由解析器；不写时每次构建和测试都警告「下个大版本默认改成 true」
  caseSensitive: true,
} as const satisfies FileRoutesOptions
