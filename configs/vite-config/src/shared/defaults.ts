/**
 * 只补缺省值：`config` 钩子的返回值会被 Vite 深合并进配置，而且标量以返回值为准，
 * 所以只能返回用户（以及排在前面的插件）没有写过的字段。
 */

import type { UserConfig } from 'vite'

import path from 'node:path'

/** 项目根目录：和 Vite 一样，`root` 没写时是当前工作目录 */
export function projectRoot(config: UserConfig): string {
  return path.resolve(config.root ?? process.cwd())
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
  )
}

/**
 * 返回 `defaults` 中 `current` 没有写的部分；两边都是普通对象时逐层比较，
 * 其余情况（标量、数组、函数）只要 `current` 写了就整个以 `current` 为准。
 * 没有需要补的字段时返回 `undefined`。
 */
export function missingDefaults<T extends Record<string, unknown>>(
  current: object | undefined,
  defaults: T,
): Partial<T> | undefined {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(defaults)) {
    if (value === undefined) continue
    const existing = (current as Record<string, unknown> | undefined)?.[key]
    if (existing === undefined) {
      result[key] = value
    } else if (isPlainObject(existing) && isPlainObject(value)) {
      const nested = missingDefaults(existing, value)
      if (nested) result[key] = nested
    }
  }
  return Object.keys(result).length > 0 ? (result as Partial<T>) : undefined
}
