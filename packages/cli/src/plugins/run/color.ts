/** 上色：每个包一种颜色，按包名算，增删别的包时不变 */

import { styleText } from 'node:util'

/** 6 种基础色加各自的亮色：本仓库 13 个包用到 9 种，列表里相邻的两个包没有同色 */
const PALETTE = [
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'redBright',
  'greenBright',
  'yellowBright',
  'blueBright',
  'magentaBright',
  'cyanBright',
] as const

/** 一种样式：颜色或修饰（粗体、下划线等） */
export type Style = Exclude<Parameters<typeof styleText>[0], unknown[]>

type Paint = (styles: Style[], text: string) => string

/** 包名的 FNV-1a 哈希取模 */
export function packageColor(name: string): (typeof PALETTE)[number] {
  let hash = 2_166_136_261
  for (const char of name) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619) >>> 0
  return PALETTE[hash % PALETTE.length] ?? 'red'
}

/**
 * 上色的函数。上不上色由内核判断（`mode.color`：stdout 接着终端、不是 agent、没被 NO_COLOR 关掉），
 * `validateStream: false` 不让 Node 再按流判断一次，和状态行、别的插件用同一个开关
 */
export function painter(isColored: boolean): Paint {
  return (styles, text) =>
    !isColored || styles.length === 0 ? text : styleText(styles, text, { validateStream: false })
}
