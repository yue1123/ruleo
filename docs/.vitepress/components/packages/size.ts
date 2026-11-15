const UNITS = ['kB', 'MB', 'GB']

/** 保留的小数位：小于 10 时一位，否则取整 */
function round(value: number): number {
  return Number(value.toFixed(value < 10 ? 1 : 0))
}

/** 字节数 → `1.3 kB`（十进制单位，与 npm 一致）；按四舍五入后的值决定是否进位，避免出现「1000 kB」 */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  let value = bytes / 1000
  let unit = 0
  while (round(value) >= 1000 && unit < UNITS.length - 1) {
    value /= 1000
    unit++
  }
  const rounded = round(value)
  return `${rounded.toFixed(rounded < 10 ? 1 : 0)} ${UNITS[unit]}`
}
