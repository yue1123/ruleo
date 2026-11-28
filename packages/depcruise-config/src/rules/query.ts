import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/**
 * TanStack Query 只在逻辑层（Vue 的 composables、React 的 hooks）里用：服务端数据统一封装成 `useXxx`，
 * 组件只拿结果。源码目录第一级的文件（入口 main.ts、App.vue / App.tsx）也可以用，
 * 它们要安装 VueQueryPlugin、写 QueryClientProvider。只引用类型不受限制
 */
export function queryRule<const Name extends string>(
  name: Name,
  { root, layers }: RuleContext,
  {
    logicLayer,
    packageName,
    comment,
  }: { logicLayer: string; packageName: string; comment: string },
): NamedRule & { name: Name } {
  return {
    name,
    severity: 'error',
    comment,
    from: { path: `^${root}/`, pathNot: [layers([logicLayer]), `^${root}/[^/]+$`] },
    to: {
      path: `(^|/)node_modules/${escapeRegExp(packageName)}/`,
      dependencyTypesNot: ['type-only'],
    },
  }
}
