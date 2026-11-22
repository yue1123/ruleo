/**
 * 环境变量的值解析成对应的类型，作为 `define` 交给 Vite。
 */

import type { UserConfig } from 'vite'

import path from 'node:path'
import { loadEnv, resolveEnvPrefix } from 'vite'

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

/**
 * 把环境变量的字符串值解析成对应的类型：
 * `true` / `false` → 布尔值；转回字符串后不变的数字 → 数字（`1.10`、`0123` 保持字符串）；
 * 以 `{` 或 `[` 开头且是合法 JSON → JSON；其余保持字符串。不对值求值。
 */
export function parseValue(raw: string): EnvironmentValue {
  if (raw === 'true') return true
  if (raw === 'false') return false
  const number = Number(raw)
  if (raw.trim() !== '' && String(number) === raw) return number
  if (/^\s*[[{]/.test(raw)) {
    try {
      return JSON.parse(raw) as EnvironmentValue
    } catch {
      return raw
    }
  }
  return raw
}

/** 解析后不是字符串的值，作为 `define` 的缺省值：字符串 Vite 自己就会替换，用户写了的同名 define 优先 */
export function defineDefaults(config: UserConfig, mode: string): Partial<UserConfig> | undefined {
  if (config.envDir === false) return undefined
  const environmentDirectory = path.resolve(projectRoot(config), config.envDir ?? '')
  const loaded = loadEnv(mode, environmentDirectory, resolveEnvPrefix(config))
  const define: Record<string, string> = {}
  for (const [key, raw] of Object.entries(loaded)) {
    const value = parseValue(raw)
    if (typeof value !== 'string') define[`import.meta.env.${key}`] = JSON.stringify(value)
  }
  return missingDefaults(config, { define })
}
