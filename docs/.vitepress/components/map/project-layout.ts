/** 「完整项目」的排版：中间是文件树，一行一个文件；左右两边各是一列有关系的东西。只做计算，不碰 DOM */

import type { Box } from './sizes'
import type { TreeEntry } from './layout'
import type { IsOpen } from './file-tree'
import type { ProjectView } from './types'

import { sizeOf } from './sizes'
import { indexItem } from './layout'
import { placeRows, fileTreeSize } from './file-tree'

/** 文件树和两边之间留给箭头的宽度 */
const COLUMN_GAP = 150
/** 同一侧的线最多往外绕多远，要小于 COLUMN_GAP，才不会碰到旁边的一列 */
export const PROJECT_BULGE = 96
const ITEM_GAP = 10
const HEADING_GAP = 26

export function indexProject(project: ProjectView): Map<string, TreeEntry> {
  const entries = new Map<string, TreeEntry>()
  indexItem(entries, project.files, { color: 'blue' })
  for (const { side, color, items } of project.columns) {
    for (const item of items) entries.set(item.id, { item, ancestors: [], depth: 1, side, color })
  }
  return entries
}

function placeColumns(
  project: ProjectView,
  side: 'left' | 'right',
  edge: number,
  boxes: Map<string, Box>,
): void {
  const items = project.columns
    .filter((column) => column.side === side)
    .flatMap((column) => column.items)
  const gaps = items.map((item, index) => {
    if (index === 0) return 0
    return item.shape === 'heading' ? HEADING_GAP : ITEM_GAP
  })
  const height = items.reduce((sum, item, index) => sum + gaps[index]! + sizeOf(item).height, 0)
  let top = -height / 2
  for (const [index, item] of items.entries()) {
    const size = sizeOf(item)
    top += gaps[index]!
    // 靠近文件树的一侧对齐
    boxes.set(item.id, { ...size, left: side === 'left' ? -edge - size.width : edge, top })
    top += size.height
  }
}

export function layoutProject(project: ProjectView, isOpen: IsOpen): Map<string, Box> {
  const { files } = project
  const boxes = new Map<string, Box>()
  const header = sizeOf(files)
  const rows = isOpen(files.id) ? files.children : []
  const size = fileTreeSize(files.children, isOpen)
  const width = Math.max(size.width, header.width)
  const left = -width / 2
  const top = -(header.height + (rows.length > 0 ? size.height : 0)) / 2
  boxes.set(files.id, { left, top, width, height: header.height })
  placeRows(rows, isOpen, { left, top: top + header.height }, boxes)
  placeColumns(project, 'left', width / 2 + COLUMN_GAP, boxes)
  placeColumns(project, 'right', width / 2 + COLUMN_GAP, boxes)
  return boxes
}
