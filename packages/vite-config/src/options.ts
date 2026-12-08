/**
 * 选项校验与解析。选项名写错、值的类型不对都直接报错，不静默忽略。
 */

import type { Feature, ConventionName, ConventionsOptions } from './types.ts'

import { isPlainObject } from './shared/defaults.ts'
import { ConventionsError } from './shared/errors.ts'

/** 每个选项的默认开关，也是合法选项名的清单 */
export const ENABLED_BY_DEFAULT = {
  paths: true,
  env: true,
  metadata: true,
  i18nImages: true,
  chunkReload: true,
  legacy: false,
  compression: false,
  analyze: false,
  fileRoutes: false,
} as const satisfies Record<ConventionName, boolean>

/** 只接受布尔值的选项 */
const BOOLEAN_ONLY: ReadonlySet<ConventionName> = new Set(['paths', 'metadata', 'chunkReload'])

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
 * 开启时返回用户写的选项（`true` 或没写时是空对象），子选项的默认值由各插件自己补。
 */
export function resolveFeature<T extends object>(
  name: ConventionName,
  value: Feature<T> | undefined,
): T | undefined {
  const enabled = value === undefined ? ENABLED_BY_DEFAULT[name] : value !== false
  if (!enabled) return undefined
  return typeof value === 'object' ? value : ({} as T)
}
