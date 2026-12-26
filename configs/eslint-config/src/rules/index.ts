/**
 * 本包自己写的规则，注册为 `ruleo/` 前缀（与 @ruleo/stylelint-config 的自定义规则一致）。
 */

import type { ESLint } from 'eslint'

import { PACKAGE_DIGEST } from '../cache-digest.ts'
import { testsDirectory } from './tests-directory.ts'
import { noHitAreaAfter } from './no-hit-area-after.ts'
import { componentDirectory } from './component-directory.ts'
import { routerViewInParentRoute } from './router-view-in-parent-route.ts'

export const pluginCustomRules: ESLint.Plugin = {
  // version 进 ESLint 缓存的 hash：只改规则的实现时缓存也会失效（见 cache-digest.ts）
  meta: { name: '@ruleo/eslint-config', version: PACKAGE_DIGEST },
  rules: {
    'component-directory': componentDirectory,
    'no-hit-area-after': noHitAreaAfter,
    'router-view-in-parent-route': routerViewInParentRoute,
    'tests-directory': testsDirectory,
  },
}
