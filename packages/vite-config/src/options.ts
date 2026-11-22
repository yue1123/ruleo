/**
 * 选项校验与解析。选项名写错、值的类型不对都直接报错，不静默忽略。
 */

import type { Feature, ConventionName, ConventionsOptions } from './types.ts'

import { isPlainObject } from './defaults.ts'
import { ConventionsError } from './errors.ts'

/** 每个选项的默认开关，也是合法选项名的清单 */
export const ENABLED_BY_DEFAULT = {
  paths: true,
  env: true,
  metadata: true,
  i18nImages: true,
  legacy: false,
  compression: false,
  analyze: false,
} as const satisfies Record<ConventionName, boolean>

/** 只接受布尔值的选项 */
const BOOLEAN_ONLY: ReadonlySet<ConventionName> = new Set(['paths', 'metadata'])

function isConventionName(name: string): name is ConventionName {
  return Object.hasOwn(ENABLED_BY_DEFAULT, name)
}

export function validateOptions(options: unknown): asserts options is ConventionsOptions {
  if (!isPlainObject(options)) {
    throw new ConventionsError('conventions() 的参数必须是对象，例如 conventions({ legacy: true })')
  }
  const valid = Object.keys(ENABLED_BY_DEFAULT).join('、')
  for (const [name, value] of Object.entries(options)) {
    if (!isConventionName(name)) {
      throw new ConventionsError(`conventions() 没有选项 "${name}"：可用的选项是 ${valid}`)
    }
    if (value === undefined || typeof value === 'boolean') continue
    if (BOOLEAN_ONLY.has(name)) {
      throw new ConventionsError(`conventions({ ${name} }) 只接受 true / false`)
    }
    if (!isPlainObject(value)) {
      throw new ConventionsError(
        `conventions({ ${name} }) 只接受 true / false 或选项对象，例如 conventions({ ${name}: {} })`,
      )
    }
  }
}

/**
 * 解析一个功能的开关和选项：关闭时返回 `undefined`，
 * 开启时返回默认选项与用户选项的浅合并（用户选项优先）。
 */
export function resolveFeature<T extends object>(
  name: ConventionName,
  value: Feature<T> | undefined,
  defaults: Partial<T> = {},
): Partial<T> | undefined {
  const enabled = value === undefined ? ENABLED_BY_DEFAULT[name] : value !== false
  if (!enabled) return undefined
  return typeof value === 'object' ? { ...defaults, ...value } : { ...defaults }
}
