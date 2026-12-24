/** 连线怎么走：分支的线从上级长到下级，关系的箭头连着两个节点。只算 SVG 路径，不碰 DOM */

import type { Box } from './sizes'
import type { PlacedItem } from './layout'
import type { EdgeView, BranchColor } from './types'

import { right, centerX, centerY } from './layout'

type Side = 'left' | 'right'

/** 关系的一头 */
export interface RouteEnd {
  box: Box
  /** 离中心远的一侧 */
  outer: Side
  /** 连到同一列时从哪一侧绕，平时是外侧；外侧挨着展开的文件树时从里侧绕，线不压在文件名上 */
  around: Side
  /** 外侧边上有展开收起的圆圈，箭头要停在圆圈外面 */
  hasToggle: boolean
  /** 文件树里的一行 */
  isRow: boolean
}

/** 连线只看两头：节点之间的关系，或者路线的先后 */
export type Link = Pick<EdgeView, 'from' | 'to'>

interface Route {
  key: string
  edge: Link
  path: string
}

/** 箭头和节点之间留的空 */
const GAP = 3
const TOGGLE_GAP = 14
/** 文件树里两行之间的线最多往外绕多远：行挨得近，不用绕太开 */
const ROW_BULGE = 96
/** 文件和别的节点之间：文件树已经比上下的节点宽，稍微绕出去一点就分得清 */
const TREE_BULGE = 40
/** 挨得再近也至少绕出去这么多 */
const BASE_BULGE = 24
/** 文件树外侧的线一共占多宽 */
export const TREE_LINES_WIDTH = BASE_BULGE + TREE_BULGE

function toPath(...points: number[]): string {
  const [x, y, ...curve] = points.map((value) => value.toFixed(1))
  return `M${x} ${y}C${curve.join(' ')}`
}

/** 分支的线：从上级的外侧边出发，平着接到下级 */
function drawBranch(parent: Box, child: Box): string {
  const isRight = centerX(child) >= centerX(parent)
  const startX = isRight ? right(parent) : parent.left
  const endX = isRight ? child.left : right(child)
  const middle = (startX + endX) / 2
  return toPath(
    startX,
    centerY(parent),
    middle,
    centerY(parent),
    middle,
    centerY(child),
    endX,
    centerY(child),
  )
}

type Placed = ReadonlyMap<string, PlacedItem>
type Boxes = ReadonlyMap<string, Box>

interface BranchLine {
  id: string
  path: string
  color: BranchColor
  width: number
}

/** 思维导图的分支。文件树靠缩进表示层级，不画线 */
export function branchLines(placed: Placed, boxes: Boxes): BranchLine[] {
  return Array.from(placed, ([id, { item, ancestors, depth, color }]) => {
    const parent = boxes.get(ancestors.at(-1) ?? '')
    const box = boxes.get(id)
    if (!parent || !box || !color || item.shape === 'row') return []
    return { id, path: drawBranch(parent, box), color, width: Math.max(4 - depth, 1.25) }
  }).flat()
}

/** 文件树最后一行下面留的空 */
const PANEL_PADDING = 8

interface FilePanel {
  /** 文件树挂在哪一项上 */
  id: string
  box: Box
  color?: BranchColor
  /** 从那一项连过来的线；它自己就在底板上时没有 */
  path?: string
}

/** 文件树的底板：跟着看得见的行伸缩。「完整项目」里连着标题那一行，思维导图里用线连到项目上 */
export function filePanels(placed: Placed, boxes: Boxes): FilePanel[] {
  const panels = new Map<string, Box>()
  for (const [id, { treeId }] of placed) {
    const box = boxes.get(id)
    if (!box || treeId === undefined) continue
    const { left, top, width } = panels.get(treeId) ?? box
    panels.set(treeId, { left, top, width, height: box.top + box.height - top })
  }
  return Array.from(panels, ([id, panel]) => {
    const owner = placed.get(id)
    const parent = owner?.treeId === undefined ? boxes.get(id) : undefined
    return {
      id,
      box: { ...panel, height: panel.height + PANEL_PADDING },
      color: owner?.color,
      path: parent && drawBranch(parent, panel),
    }
  })
}

/** 左右方向上有重叠，就是排在同一列：线从侧面绕，不从别的节点中间穿过去 */
function isSameColumn(a: Box, b: Box): boolean {
  return a.left < right(b) && b.left < right(a)
}

function chooseSides(from: RouteEnd, to: RouteEnd): [Side, Side] {
  if (isSameColumn(from.box, to.box)) {
    const side = from.around === from.outer ? to.around : from.around
    return [side, side]
  }
  return centerX(to.box) > centerX(from.box) ? ['right', 'left'] : ['left', 'right']
}

/** 一侧只有一个出入口，在边的正中间：同一个节点的几条线从这里散开，不会挤在边上 */
function portX({ box, outer, hasToggle }: RouteEnd, side: Side): number {
  const gap = hasToggle && side === outer ? TOGGLE_GAP : GAP
  return side === 'left' ? box.left - gap : right(box) + gap
}

function drawRelation(from: RouteEnd, to: RouteEnd, maxBulge: number): string {
  const [fromSide, toSide] = chooseSides(from, to)
  const x1 = portX(from, fromSide)
  const x2 = portX(to, toSide)
  const y1 = centerY(from.box)
  const y2 = centerY(to.box)
  if (fromSide !== toSide) {
    const middle = (x1 + x2) / 2
    return toPath(x1, y1, middle, y1, middle, y2, x2, y2)
  }
  // 同一列：离得越远绕得越开，几条线才分得清
  const treeBulge = from.isRow && to.isRow ? ROW_BULGE : TREE_BULGE
  const limit = from.isRow || to.isRow ? treeBulge : maxBulge
  const bulge = BASE_BULGE + Math.min(Math.abs(y2 - y1) * 0.4, limit)
  const x = fromSide === 'right' ? Math.max(x1, x2) + bulge : Math.min(x1, x2) - bulge
  return toPath(x1, y1, x, y1, x, y2, x2, y2)
}

/** ends 按图上每一项的 id 找，两头有一头不在图上的不画。maxBulge：同一列的线最多往外绕多远 */
export function routeEdges(
  edges: Link[],
  ends: ReadonlyMap<string, RouteEnd>,
  maxBulge: number,
): Route[] {
  return edges.flatMap((edge) => {
    const from = ends.get(edge.from)
    const to = ends.get(edge.to)
    if (!from || !to) return []
    return { key: `${edge.from}>${edge.to}`, edge, path: drawRelation(from, to, maxBulge) }
  })
}
