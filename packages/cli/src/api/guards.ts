/** 判断没有类型保证的值（插件的声明、`package.json` 的内容、解析出来的 JSON）是什么 */

/** 普通的对象，能按键取值；数组和 null 不算 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
