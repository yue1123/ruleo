/*
 * 像素螃蟹：代表 agent。用小方块拼出来，和场景里的粒子是同一种画法。
 * `#` 是身体，`o` 是眼睛（用背景色画，镂空），`.` 不画；最后一行是腿，走动时两帧交替。
 */

import type { Point } from './shared'

import { circle } from './shared'

const BODY = ['..#######..', '..#o###o#..', '###########', '..#######..']
const LEGS = ['..#.#.#.#..', '.#..#.#..#.']
const WIDTH = BODY[0]?.length ?? 0
const ROWS = BODY.length + 1

interface CrabStyle {
  color: string
  /** 眼睛的颜色，一般是背景色 */
  eye: string
  /** 一个像素格的边长（CSS 像素） */
  pixel: number
  alpha: number
  /** 腿用第几帧 */
  step: number
}

/** 画一只螃蟹，foot 是脚下（底边中点）的位置 */
export function drawCrab(context: CanvasRenderingContext2D, foot: Point, style: CrabStyle): void {
  const { pixel, alpha } = style
  const rows = [...BODY, LEGS[style.step % LEGS.length] as string]
  const left = foot.x - (WIDTH * pixel) / 2
  const top = foot.y - ROWS * pixel
  // 每格留一点缝，看起来是一颗颗粒子
  const size = pixel * 0.86

  context.fillStyle = style.color
  context.globalAlpha = alpha * 0.12
  context.fill(circle({ x: foot.x, y: foot.y - (ROWS * pixel) / 2 }, WIDTH * pixel * 0.62))

  context.globalAlpha = alpha
  for (const [row, line] of rows.entries()) {
    for (const [column, cell] of [...line].entries()) {
      if (cell === '.') continue
      context.fillStyle = cell === 'o' ? style.eye : style.color
      context.fillRect(left + column * pixel, top + row * pixel, size, size)
    }
  }
  context.globalAlpha = 1
}
