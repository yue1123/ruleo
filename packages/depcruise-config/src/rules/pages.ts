import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/**
 * 能原样拼进正则的目录名：dependency-cruiser 把 `from` 里捕获的分组原样替换进 `to` 的正则、不做转义，
 * 约定式路由的 `[id]`、`(admin)` 这类名字拼进去会变成正则语法，所以只捕获不含正则符号的名字
 */
const PLAIN_NAME = String.raw`[^/.\\()[\]{}*+?|^$]+`

function pagesPattern({ root }: RuleContext, directories: readonly string[]): string {
  return `^${root}/(${directories.map((directory) => escapeRegExp(directory)).join('|')})/`
}

/**
 * 页面文件：页面目录下、不在任何 `components/` 目录里的组件文件（Vue 是 `.vue`）。
 * 和 vue-router 5 约定式路由（原 unplugin-vue-router）的约定一致：页面目录下的 `.vue` 都会生成路由，`components/` 要在插件的 `exclude` 里排除
 */
export function pageFilePattern(
  context: RuleContext,
  { directories, extension }: { directories: readonly string[]; extension: string },
): string {
  // 两个否定前瞻分开写：合成 `(.*/)?` 是嵌套量词，dependency-cruiser 认为不安全，直接拒绝整份配置
  return String.raw`${pagesPattern(context, directories)}(?!components/)(?!.*/components/).*\.${extension}$`
}

/**
 * 页面文件只能被路由表引用：手写路由时只有 router/ 引用它，约定式路由时没有代码引用它（由插件生成路由）。
 * 被其他文件引用，说明它其实是页面的组成部分，应该放进 `components/`。只引用类型不受限制。
 *
 * `checkedLayers` 是分层规则已经禁止引用页面层的那些层，这里不再重复报
 */
export function pageEntryRule<const Name extends string>(
  name: Name,
  context: RuleContext,
  {
    directories,
    extension,
    checkedLayers,
    comment,
  }: {
    directories: readonly string[]
    extension: string
    checkedLayers: readonly string[]
    comment: string
  },
): NamedRule & { name: Name } {
  return {
    name,
    severity: 'error',
    comment,
    from: { pathNot: context.layers(['router', ...checkedLayers]) },
    to: {
      path: pageFilePattern(context, { directories, extension }),
      dependencyTypesNot: ['type-only'],
    },
  }
}

/**
 * 页面之间不能互相引用。按页面目录下的**第一级名字**分组，同一组里可以互相引用：
 * `views/order.vue`、`views/order/` 下的文件属于同一组。只引用类型不受限制。
 *
 * 第一级名字带正则符号（如约定式路由的 `(admin)/`、`[id].vue`）时这条规则不检查它，见 PLAIN_NAME。
 * `exceptTargets` 是已经由别的规则检查的被引用方（如页面文件），这里不再重复报。
 */
export function pageIsolationRule<const Name extends string>(
  name: Name,
  context: RuleContext,
  {
    directories,
    comment,
    exceptTargets,
  }: { directories: readonly string[]; comment: string; exceptTargets?: string },
): NamedRule & { name: Name } {
  const pages = pagesPattern(context, directories)
  const sameGroup = `${pages}$2([/.]|$)`
  return {
    name,
    severity: 'error',
    comment,
    // $2 是页面目录下的第一级名字（$1 是页面目录本身）
    from: { path: `${pages}(${PLAIN_NAME})([/.]|$)` },
    // 只引用类型不会把另一个页面的运行时逻辑（路由参数、请求、守卫）带进来
    to: {
      path: pages,
      pathNot: exceptTargets === undefined ? sameGroup : [sameGroup, exceptTargets],
      dependencyTypesNot: ['type-only'],
    },
  }
}
