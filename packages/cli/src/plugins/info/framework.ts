/**
 * 按依赖认一个包用的框架：`dependencies` / `peerDependencies` 里有 vue 或 react。
 * 不看 `devDependencies`：只在那里出现的多半是测试样例或文档站用的（如共享 lint 配置的包、VitePress 的文档站），
 * 包本身不是这个框架的应用或组件库。两个都有时不猜。
 *
 * 先放在本插件里，没有做成内核服务：现在只有 `info.project` 用它，等 check 或别的插件也要用时再提到 `workspace` 上。
 */

import type { Framework } from './types.ts'
import type { WorkspacePackage } from '../../index.ts'

const FRAMEWORKS: readonly Framework[] = ['vue', 'react']
const RUNTIME_FIELDS = ['dependencies', 'peerDependencies'] as const

export function detectFramework({ manifest }: WorkspacePackage): Framework | undefined {
  const found = FRAMEWORKS.filter((framework) =>
    RUNTIME_FIELDS.some((field) => {
      const dependencies = manifest[field]
      return (
        typeof dependencies === 'object' &&
        dependencies !== null &&
        Object.hasOwn(dependencies, framework)
      )
    }),
  )
  return found.length === 1 ? found[0] : undefined
}
