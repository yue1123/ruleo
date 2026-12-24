/**
 * 思维导图的排版：中心在原点，分支向左右两边长，同一层的节点对齐成一列。
 * 只做计算，不碰 DOM：节点的大小按字数估出来再写回元素，服务端渲染时就能排好
 */

import type { Box } from './sizes'
import type { IsOpen } from './file-tree'
import type { RootItem, TreeItem, BranchItem, BranchColor } from './types'

import { sizeOf } from './sizes'
import { placeRows, isFileTree, fileTreeSize } from './file-tree'

/** 画布里的一块范围 */
export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Offset {
  x: number
  y: number
}

/** 树里的一项和它的来路，收起来的也在 */
export interface TreeEntry {
  item: TreeItem
  /** 中心是 0，分支是 1 */
  depth: number
  /** 从中心到上一层，不含自己 */
  ancestors: string[]
  /** 画在哪一项的文件树底板上；不在文件树里时没有 */
  treeId?: string
  /** 文件树里的第几层，从 1 开始；不是文件树的行时没有 */
  rowDepth?: number
  /** 在中心的哪一边，中心和文件树没有 */
  side?: BranchItem['side']
  /** 中心没有 */
  color?: BranchColor
}

/** 排好位置的一项 */
export interface PlacedItem extends TreeEntry {
  box: Box
  isOpen: boolean
}

export const right = (box: Box): number => box.left + box.width
const bottom = (box: Box): number => box.top + box.height
export const centerX = (box: Box): number => box.left + box.width / 2
export const centerY = (box: Box): number => box.top + box.height / 2

/** 相邻两层之间的横向间隔，分支的线在这里拐弯 */
const COLUMN_GAP = 58
const ROOT_GAP = 72

/** 同一个上级下面，相邻两项的纵向间隔 */
function rowGap(parent: TreeItem, depth: number): number {
  if (depth === 0) return 30
  const [first] = parent.children
  // 两棵文件树都展开时，底板之间也要分得开
  if (first && isFileTree(first)) return 28
  if (first?.shape === 'fact') return 5
  return first?.shape === 'group' ? 14 : 8
}

/** 把一项连同下级摊平放进 entries，place 是它们在图上的哪一边、什么颜色 */
export function indexItem(
  entries: Map<string, TreeEntry>,
  item: TreeItem,
  place: Pick<TreeEntry, 'side' | 'color'>,
  ancestors: string[] = [],
): void {
  const parentId = ancestors.at(-1) ?? ''
  const parent = entries.get(parentId)
  const entry: TreeEntry = { ...place, item, ancestors, depth: ancestors.length }
  if (item.shape === 'row') {
    entry.treeId = parent?.treeId ?? parentId
    entry.rowDepth = (parent?.rowDepth ?? 0) + 1
  } else if (item.shape === 'project') {
    entry.treeId = item.id
  }
  entries.set(item.id, entry)
  for (const child of item.children) indexItem(entries, child, place, [...ancestors, item.id])
}

/** 把整棵树摊平，按阅读顺序排：一个分支看完再看下一个 */
export function indexTree(root: RootItem): Map<string, TreeEntry> {
  const entries = new Map<string, TreeEntry>([[root.id, { item: root, depth: 0, ancestors: [] }]])
  for (const branch of root.children) {
    indexItem(entries, branch, { side: branch.side, color: branch.color }, [root.id])
  }
  return entries
}

/** 能不能展开收起。中心和「完整项目」的根目录总是展开着 */
export function canToggle(item: TreeItem): boolean {
  return item.children.length > 0 && item.shape !== 'root' && item.shape !== 'project'
}

/** 一个节点连同展开的下级一共占多高 */
function subtreeHeight(item: TreeItem, depth: number, isOpen: IsOpen): number {
  const { height } = sizeOf(item)
  return isOpen(item.id)
    ? Math.max(height, childrenHeight(item, item.children, depth, isOpen))
    : height
}

function childrenHeight(
  parent: TreeItem,
  children: TreeItem[],
  depth: number,
  isOpen: IsOpen,
): number {
  if (isFileTree(parent)) return fileTreeSize(children, isOpen).height
  const gaps = rowGap(parent, depth) * (children.length - 1)
  return children.reduce((sum, child) => sum + subtreeHeight(child, depth + 1, isOpen), gaps)
}

/** 每一层最宽的节点，下标是层数 */
function columnWidths(
  items: TreeItem[],
  depth: number,
  isOpen: IsOpen,
  widths: number[],
): number[] {
  for (const item of items) {
    widths[depth] = Math.max(widths[depth] ?? 0, sizeOf(item).width)
    if (!isOpen(item.id)) continue
    if (isFileTree(item)) {
      const { width } = fileTreeSize(item.children, isOpen)
      widths[depth + 1] = Math.max(widths[depth + 1] ?? 0, width)
    } else {
      columnWidths(item.children, depth + 1, isOpen, widths)
    }
  }
  return widths
}

/** 排中心的一边：上级对着下级的中间，结果写进 boxes */
function placeSide(
  root: RootItem,
  side: BranchItem['side'],
  isOpen: IsOpen,
  boxes: Map<string, Box>,
): void {
  const branches = root.children.filter((branch) => branch.side === side)
  const widths = columnWidths(branches, 1, isOpen, [])

  /** edge 是这一列靠近中心的边，middle 是上级的高度 */
  const place = (parent: TreeItem, depth: number, edge: number, middle: number): void => {
    const children = parent === root ? branches : parent.children
    let top = middle - childrenHeight(parent, children, depth - 1, isOpen) / 2
    if (isFileTree(parent)) {
      const { width } = fileTreeSize(children, isOpen)
      placeRows(children, isOpen, { left: side === 'right' ? edge : -edge - width, top }, boxes)
      return
    }
    for (const child of children) {
      const { width, height } = sizeOf(child)
      const total = subtreeHeight(child, depth, isOpen)
      const center = top + total / 2
      const left = side === 'right' ? edge : -edge - width
      boxes.set(child.id, { left, top: center - height / 2, width, height })
      if (isOpen(child.id)) place(child, depth + 1, edge + widths[depth]! + COLUMN_GAP, center)
      top += total + rowGap(parent, depth - 1)
    }
  }
  place(root, 1, sizeOf(root).width / 2 + ROOT_GAP, 0)
}

/** 把算好的位置和拖动的偏移合起来。没有位置的（上级收着）不在结果里；拖动一个节点时，它的下级跟着走 */
export function placeEntries(
  entries: ReadonlyMap<string, TreeEntry>,
  boxes: ReadonlyMap<string, Box>,
  offsets: Record<string, Offset>,
  isOpen: IsOpen,
): Map<string, PlacedItem> {
  const placed = new Map<string, PlacedItem>()
  for (const [id, entry] of entries) {
    const box = boxes.get(id)
    if (!box) continue
    let { left, top } = box
    for (const key of [...entry.ancestors, id]) {
      left += offsets[key]?.x ?? 0
      top += offsets[key]?.y ?? 0
    }
    placed.set(id, { ...entry, box: { ...box, left, top }, isOpen: isOpen(id) })
  }
  return placed
}

export function layoutTree(root: RootItem, isOpen: IsOpen): Map<string, Box> {
  const { width, height } = sizeOf(root)
  const boxes = new Map([[root.id, { left: -width / 2, top: -height / 2, width, height }]])
  placeSide(root, 'left', isOpen, boxes)
  placeSide(root, 'right', isOpen, boxes)
  return boxes
}

/** 展开收起的圆圈骑在节点的外侧边上，范围要把它算进去 */
const TOGGLE_OVERHANG = 12

export function boundsOf(boxes: Iterable<Box>): Bounds | undefined {
  let result: Bounds | undefined
  for (const box of boxes) {
    result = {
      left: Math.min(result?.left ?? Infinity, box.left - TOGGLE_OVERHANG),
      top: Math.min(result?.top ?? Infinity, box.top),
      right: Math.max(result?.right ?? -Infinity, right(box) + TOGGLE_OVERHANG),
      bottom: Math.max(result?.bottom ?? -Infinity, bottom(box)),
    }
  }
  return result
}
