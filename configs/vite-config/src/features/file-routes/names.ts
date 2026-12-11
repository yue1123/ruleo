/**
 * 路由名的重名检查。默认的大驼峰名字（vue-router 自带的 getPascalCaseRouteName）会把不同的文件变成同一个名字：
 * `users/[id].vue` 和 `users-id.vue` 都是 `UsersId`。vue-router 遇到同名路由时，后加的会悄悄替换先加的，
 * 所以写出路由表之前要检查
 */

import type { EditableTreeNode } from 'vue-router/unplugin'

import path from 'node:path'

import { ConventionsError } from '../../shared/errors.ts'
import { toPosix, compareStrings } from '../../shared/files.ts'

/**
 * 有重名时返回报错，没有时返回 undefined。
 * 只看会生成 name 的路由：目录分组（`/users` 这种没有组件的记录）不生成 name，用 `definePage({ name: false })` 去掉的也不算
 */
export function duplicateRouteNames(
  rootRoute: EditableTreeNode,
  root: string,
): ConventionsError | undefined {
  const files = new Map<string, string[]>()
  for (const node of rootRoute.traverseDFS()) {
    const { name, components } = node
    if (!name || components.size === 0) continue
    const file = toPosix(path.relative(root, node.component ?? components.values().next().value!))
    const list = files.get(name)
    if (list) list.push(file)
    else files.set(name, [file])
  }
  const duplicates = [...files].filter(([, list]) => list.length > 1)
  if (duplicates.length === 0) return undefined
  return new ConventionsError(
    "约定式路由有重名的路由：在其中一个页面里用 definePage({ name: '...' }) 另起名字，或者改文件名",
    duplicates.map(([name, list]) => `${name}：${list.toSorted(compareStrings).join('、')}`),
  )
}
