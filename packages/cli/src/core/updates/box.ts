/**
 * 圆角框，样子和 pnpm 的更新提示一样（它用 boxen：黄色圆角、四周留白、文字居中）。
 * 自己画：只用到这一种样式，中文的宽度也已经有 displayWidth 能算。
 */

import { stripVTControlCharacters } from 'node:util'

import { displayWidth } from '../../api/display-width.ts'

/** 上色；不该有颜色时原样返回 */
export type Paint = (color: 'green' | 'magenta' | 'red' | 'yellow', text: string) => string

/** 框离终端左边、文字离边框各空几列 */
const INDENT = ' '.repeat(3)

/** `lines` 可以带颜色码。`columns` 是终端有几列：放不下时不画框，折行的边框比没有更乱 */
export function box(
  lines: string[],
  { columns, paint }: { columns: number | undefined; paint: Paint },
): string {
  const widths = lines.map((line) => displayWidth(stripVTControlCharacters(line)))
  const textWidth = Math.max(...widths)
  const innerWidth = textWidth + INDENT.length * 2
  // 左右边框各占一列；拿不到列数时当成放得下
  if (columns !== undefined && columns > 0 && INDENT.length + innerWidth + 2 > columns) {
    return lines.join('\n')
  }
  const border = (text: string): string => paint('yellow', text)
  const row = (content: string): string => `${INDENT}${border('│')}${content}${border('│')}`
  const blank = row(' '.repeat(innerWidth))
  const rows = lines.map((line, index) => {
    const space = textWidth - (widths[index] ?? 0)
    const left = Math.floor(space / 2)
    return row(`${INDENT}${' '.repeat(left)}${line}${' '.repeat(space - left)}${INDENT}`)
  })
  const edge = '─'.repeat(innerWidth)
  return [
    `${INDENT}${border(`╭${edge}╮`)}`,
    blank,
    ...rows,
    blank,
    `${INDENT}${border(`╰${edge}╯`)}`,
    '',
  ].join('\n')
}
