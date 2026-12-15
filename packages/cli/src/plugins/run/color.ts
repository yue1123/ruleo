/** 上色：每个包一种颜色，按包名算，同一批包里不重复 */

import { styleText } from 'node:util'

/**
 * 256 色里的 16 种，按色相排：OKLab 亮度 0.63～0.77（深浅背景上都看得清）、彩度够高，
 * 再按两两距离最远挑出来（最近的一对差 0.108）。基础 16 色只有 12 种能用，本仓库 13 个包放不下
 */
const PALETTE = [211, 198, 196, 166, 208, 136, 178, 106, 40, 37, 33, 111, 104, 134, 177, 201]

/** 一种样式：Node 认得的颜色或修饰（粗体、下划线等），数字是 256 色的编号 */
export type Style = Exclude<Parameters<typeof styleText>[0], unknown[]> | number

type Paint = (styles: Style[], text: string) => string

/**
 * 每个包的颜色：包名的哈希（FNV-1a）定下首选的一种，按包名排在前面的包占了就顺延到下一种。
 * 所以包不超过 16 个就不会同色；增删一个包，只有和它撞上、被顺延的包会变色
 */
export function packageColors(names: Iterable<string>): Map<string, number> {
  const sorted = [...new Set(names)].toSorted((left, right) => compareStrings(left, right))
  const taken = new Set<number>()
  const colors = new Map<string, number>()
  for (const name of sorted) {
    let slot = hash(name) % PALETTE.length
    // 全占满时绕一圈回到首选
    for (let step = 0; step < PALETTE.length && taken.has(slot); step++) {
      slot = (slot + 1) % PALETTE.length
    }
    taken.add(slot)
    colors.set(name, PALETTE[slot] ?? 0)
  }
  return colors
}

/** 按码点比较：结果不随机器的语言环境变 */
function compareStrings(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

function hash(name: string): number {
  let value = 2_166_136_261
  for (const char of name) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 16_777_619) >>> 0
  return value
}

/**
 * 上色的函数。上不上色由内核判断（`mode.color`：stdout 接着终端、不是 agent、没被 NO_COLOR 关掉），
 * `validateStream: false` 不让 Node 再按流判断一次，和状态行、别的插件用同一个开关
 */
export function painter(isColored: boolean): Paint {
  return (styles, text) => {
    if (!isColored || styles.length === 0) return text
    const named = styles.filter((style) => typeof style === 'string')
    const inner = named.length === 0 ? text : styleText(named, text, { validateStream: false })
    const color = styles.findLast((style) => typeof style === 'number')
    return color === undefined ? inner : `\u{1B}[38;5;${color}m${inner}\u{1B}[39m`
  }
}
