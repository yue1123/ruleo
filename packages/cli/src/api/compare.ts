/** 按码点比较：结果不随机器的语言环境变 */
export function compareStrings(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
