import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { NO_FILE } from '../patterns.ts'

/**
 * 只放 TS 逻辑的层（`logicLayers`）不能引用组件文件（`extension` 是匹配扩展名的正则，如 Vue 的 `vue`、React 的 `[jt]sx`）。
 * 引用 `uiLayers` 下的组件已经由分层规则报错，这里只管其他位置的组件文件（如 App.vue、App.tsx、逻辑层目录里的组件）。
 * 只引用类型不受限制
 */
export function logicImportRule<const Name extends string>(
  name: Name,
  { layers }: RuleContext,
  {
    logicLayers,
    uiLayers,
    extension,
    comment,
  }: {
    logicLayers: readonly string[]
    uiLayers: readonly string[]
    extension: string
    comment: string
  },
): NamedRule & { name: Name } {
  return {
    name,
    severity: 'error',
    comment,
    from: { path: layers(logicLayers) },
    to: {
      path: String.raw`\.${extension}$`,
      pathNot: layers(uiLayers),
      dependencyTypesNot: ['type-only'],
    },
  }
}

/**
 * 只放 TS 逻辑的层（`logicLayers`）的目录里不能放组件文件。只看文件放在哪，不管有没有人引用、被谁引用：
 * 新建了还没用上的组件也要在这时就挪对地方。
 *
 * dependency-cruiser 的规则都是按引用关系写的，没有「只看文件」的写法，所以借用「被引用的次数少于 1」，
 * 引用方写成不可能匹配的路径，次数总是 0，目录里的组件文件就都会报
 */
export function logicFileRule<const Name extends string>(
  name: Name,
  { layers }: RuleContext,
  {
    logicLayers,
    extension,
    comment,
  }: { logicLayers: readonly string[]; extension: string; comment: string },
): NamedRule & { name: Name } {
  return {
    name,
    severity: 'error',
    comment,
    from: { path: NO_FILE },
    module: {
      path: String.raw`${layers(logicLayers)}.*\.${extension}$`,
      numberOfDependentsLessThan: 1,
    },
  }
}
