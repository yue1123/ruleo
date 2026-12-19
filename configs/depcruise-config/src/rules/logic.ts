import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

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

/** 只放 TS 逻辑的层（`logicLayers`）的目录里不能放组件文件：被任何文件引用到就报 */
export function logicFileRule<const Name extends string>(
  name: Name,
  { layers }: RuleContext,
  {
    logicLayers,
    extension,
    comment,
  }: { logicLayers: readonly string[]; extension: string; comment: string },
): NamedRule & { name: Name } {
  const logic = layers(logicLayers)
  return {
    name,
    severity: 'error',
    comment,
    from: { pathNot: logic },
    to: { path: String.raw`${logic}.*\.${extension}$` },
  }
}
