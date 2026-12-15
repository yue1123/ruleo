/** 按码点比较字符串：排序结果不随机器的语言设置变 */
export function compare(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}
