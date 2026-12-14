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

export type Paint = (styles: Style[], text: string) => string

/** 包名的 FNV-1a 哈希取模 */
export function packageColor(name: string): (typeof PALETTE)[number] {
  let hash = 2_166_136_261
  for (const char of name) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619) >>> 0
  return PALETTE[hash % PALETTE.length] ?? 'red'
}

/**
 * 往这个流写的文字怎么上色。上不上色由 styleText 按这个流判断：不是终端、NO_COLOR、FORCE_COLOR=0、
 * TERM=dumb 时原样输出
 */
export function painter(stream: NodeJS.WriteStream): Paint {
  return (styles, text) => (styles.length === 0 ? text : styleText(styles, text, { stream }))
}
