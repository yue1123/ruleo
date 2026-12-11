/**
 * 本包自己写的规则，注册为 `ruleo/` 前缀（与 @ruleo/stylelint-config 的自定义规则一致）。
 */

import type { ESLint } from 'eslint'

import { noHitAreaAfter } from './no-hit-area-after.ts'
import { routerViewInParentRoute } from './router-view-in-parent-route.ts'

export const pluginCustomRules: ESLint.Plugin = {
  meta: { name: '@ruleo/eslint-config' },
  rules: {
    'no-hit-area-after': noHitAreaAfter,
    'router-view-in-parent-route': routerViewInParentRoute,
  },
}
