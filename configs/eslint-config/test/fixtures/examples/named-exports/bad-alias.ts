function formatCount(count: number): string {
  return count.toLocaleString()
}

// 换个写法也是默认导出
// expect: no-restricted-syntax
export { formatCount as default }
