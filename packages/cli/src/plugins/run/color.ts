/** 上色：每个包一种颜色，按包名算，增删别的包时不变 */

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

/** 包名的 FNV-1a 哈希取模 */
export function packageColor(name: string): (typeof PALETTE)[number] {
  let hash = 2_166_136_261
  for (const char of name) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619) >>> 0
  return PALETTE[hash % PALETTE.length] ?? 'red'
}
