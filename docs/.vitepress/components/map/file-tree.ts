/** 像编辑器一样的文件树：一行一个文件，按层缩进，行与行之间不留空。只做计算，不碰 DOM */

import type { Box } from './sizes'
import type { TreeItem } from './types'

import { sizeOf, textWidth } from './sizes'

/** 这一项现在展开着没有 */
export type IsOpen = (id: string) => boolean

/** 每深一层缩进多少，与 MapNode.vue 一致 */
const INDENT = 16
/** 文件名和后面的说明之间的空 */
const CAPTION_GAP = 14

/** 下面挂着一棵文件树，不是思维导图的分支。树里面的目录不算 */
export function isFileTree(item: TreeItem): boolean {
  const [first] = item.children
  return item.shape !== 'row' && first?.shape === 'row'
}

/** 看得见的行，从上到下 */
function visibleRows(items: TreeItem[], isOpen: IsOpen): TreeItem[] {
  return items.flatMap((item) => [
    item,
    ...(isOpen(item.id) ? visibleRows(item.children, isOpen) : []),
  ])
}

function widestRow(items: TreeItem[], depth: number): number {
  return Math.max(
    0,
    ...items.map((item) => {
      const caption = textWidth(item.caption ?? '', 12, false)
      const own = sizeOf({ ...item, caption: '' }).width + depth * INDENT + CAPTION_GAP + caption
      return Math.max(own, widestRow(item.children, depth + 1))
    }),
  )
}

/** 宽度按全部展开时最宽的一行算：展开、收起目录时不变，旁边的东西不会左右跳 */
export function fileTreeSize(rows: TreeItem[], isOpen: IsOpen): { width: number; height: number } {
  const height = visibleRows(rows, isOpen).reduce((sum, item) => sum + sizeOf(item).height, 0)
  return { width: Math.ceil(widestRow(rows, 1)), height }
}

/** 从 start 往下一行行排，结果写进 boxes */
export function placeRows(
  rows: TreeItem[],
  isOpen: IsOpen,
  start: { left: number; top: number },
  boxes: Map<string, Box>,
): void {
  const { width } = fileTreeSize(rows, isOpen)
  let { top } = start
  for (const item of visibleRows(rows, isOpen)) {
    const { height } = sizeOf(item)
    boxes.set(item.id, { left: start.left, top, width, height })
    top += height
  }
}
