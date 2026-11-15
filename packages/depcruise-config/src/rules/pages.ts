import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/**
 * 页面之间不能互相引用。按页面目录下的**第一级名字**分组，同一组里可以互相引用：
 * `views/order.vue`、`views/order/` 下的文件属于同一组。只引用类型不受限制。
 */
export function pageIsolationRule<const Name extends string>(
  name: Name,
  { root }: RuleContext,
  { directories, comment }: { directories: readonly string[]; comment: string },
): NamedRule & { name: Name } {
  const pages = `^${root}/(${directories.map((directory) => escapeRegExp(directory)).join('|')})/`
  return {
    name,
    severity: 'error',
    comment,
    // $2 是页面目录下的第一级名字（$1 是页面目录本身）
    from: { path: `${pages}([^/.]+)` },
    // 只引用类型不会把另一个页面的运行时逻辑（路由参数、请求、守卫）带进来
    to: { path: pages, pathNot: `${pages}$2([/.]|$)`, dependencyTypesNot: ['type-only'] },
  }
}
