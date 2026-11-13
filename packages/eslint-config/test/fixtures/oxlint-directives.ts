// 压掉由 oxlint 执行的规则（no-self-assign）：oxlint 认这条注释，ESLint 也不能把它报成「未使用」

export function selfAssign(value: number): number {
  let current = value
  // eslint-disable-next-line no-self-assign -- 样例：故意自赋值
  current = current
  return current
}
