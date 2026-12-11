/**
 * 环境变量的值解析成对应的类型，作为 `define` 交给 Vite。
 */

import type { UserConfig } from 'vite'

import path from 'node:path'
import { loadEnv, resolveEnvPrefix } from 'vite'

import { ConventionsError } from '../../shared/errors.ts'
import { projectRoot, missingDefaults } from '../../shared/defaults.ts'

export type EnvironmentValue =
  | EnvironmentValue[]
  | boolean
  | number
  | string
  | null
  | {
      [key: string]: EnvironmentValue
    }

/** 合法的 JS 标识符（只认 ASCII）：变量名要能写成 `import.meta.env.X`，对象的键要能不加引号 */
export const IDENTIFIER = /^[A-Z_a-z$][\w$]*$/

/**
 * 变量名不是合法标识符（如 `VITE_A-B`）时报错：Vite 构建时 define 不认这种名字，生成的类型声明也会有语法错误。
 * `source` 是变量所在的文件，写进报错里
 */
export function assertVariableName(key: string, source?: string): void {
  if (IDENTIFIER.test(key)) return
  const where = source ? `（${source}）` : ' '
  throw new ConventionsError(
    `环境变量名 ${key}${where}不能写成 import.meta.env.${key}：改成只含字母、数字、下划线的名字，如 ${key.replaceAll(/[^\w$]/g, '_')}`,
    ['Vite 构建时会拒绝这种名字的 define，生成的类型声明也会有语法错误'],
  )
}

/**
 * 把环境变量的字符串值解析成对应的类型：
 * `true` / `false` → 布尔值；转回字符串后不变的有限数字 → 数字（`1.10`、`0123`、`Infinity`、`NaN` 保持字符串）；
 * 以 `{` 或 `[` 开头且是合法 JSON → JSON；其余保持字符串。不对值求值。
 */
export function parseValue(raw: string): EnvironmentValue {
  if (raw === 'true') return true
  if (raw === 'false') return false
  const number = Number(raw)
  // Infinity / NaN 转回字符串也不变，但 JSON 里没有它们（define 会变成 null），保持字符串
  if (Number.isFinite(number) && String(number) === raw) return number
  if (/^\s*[[{]/.test(raw)) {
    try {
      return JSON.parse(raw) as EnvironmentValue
    } catch {
      return raw
    }
  }
  return raw
}

/**
 * 解析后不是字符串的值，作为 `define` 的缺省值：字符串 Vite 自己就会替换，用户写了的同名 define 优先。
 * 返回值里的 `define` 就是实际补上的部分
 */
export function defineDefaults(
  config: UserConfig,
  mode: string,
): { define?: Record<string, string> } | undefined {
  if (config.envDir === false) return undefined
  const environmentDirectory = path.resolve(projectRoot(config), config.envDir ?? '')
  const loaded = loadEnv(mode, environmentDirectory, resolveEnvPrefix(config))
  const define: Record<string, string> = {}
  for (const [key, raw] of Object.entries(loaded)) {
    assertVariableName(key)
    const value = parseValue(raw)
    if (typeof value !== 'string') define[`import.meta.env.${key}`] = JSON.stringify(value)
  }
  return missingDefaults(config, { define })
}
