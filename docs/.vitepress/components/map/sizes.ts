/** 每一项占多大：按字数估出来，不用等浏览器排版 */

import type { TreeItem } from './types'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

interface SizeRule {
  label: number
  caption: number
  /** 左右内边距和边框加起来 */
  padding: number
  height: number
  mono?: boolean
}

/** 字号、内边距和高度，与 MapNode.vue 的样式一致 */
const LEAF: SizeRule = { label: 13, caption: 12, padding: 26, height: 46 }
const SIZES: Record<TreeItem['shape'], SizeRule> = {
  root: { label: 24, caption: 13, padding: 48, height: 76, mono: true },
  branch: { label: 16, caption: 12, padding: 34, height: 54 },
  group: { label: 13, caption: 12, padding: 28, height: 46 },
  fact: { label: 12, caption: 0, padding: 18, height: 24, mono: true },
  file: { ...LEAF, mono: true },
  package: { ...LEAF, mono: true },
  command: { ...LEAF, padding: 42, mono: true },
  gate: { ...LEAF, padding: 38 },
  external: LEAF,
  // 文件树，宽度由 file-tree.ts 统一
  project: { label: 16, caption: 12, padding: 60, height: 46, mono: true },
  row: { label: 13, caption: 12, padding: 62, height: 26, mono: true },
  heading: { label: 13, caption: 0, padding: 4, height: 22 },
}

/** 图标加上它和文字之间的空，再给左侧骑在边上的圆圈让出一点，与 MapNode.vue 一致 */
const ICON_WIDTH = 34

/** 名字用不用等宽字体：文件、包和命令用 */
export function isMono(shape: TreeItem['shape']): boolean {
  return SIZES[shape].mono === true
}

/** 汉字占一个字宽；等宽字体的西文是 0.6，其他西文按偏宽的算，宁可留空也不要折行 */
export function textWidth(text: string, size: number, isMono: boolean): number {
  let units = 0
  for (const character of text) {
    if ((character.codePointAt(0) ?? 0) > 0x2e_7f) units += 1
    else units += isMono ? 0.61 : 0.6
  }
  return units * size
}

export function sizeOf(item: TreeItem): { width: number; height: number } {
  const { label, caption, padding, height, mono = false } = SIZES[item.shape]
  const text = Math.max(
    textWidth(item.label, label, mono),
    textWidth(item.caption ?? '', caption, false),
  )
  return { width: Math.ceil(text + padding + (item.icon ? ICON_WIDTH : 0)), height }
}
