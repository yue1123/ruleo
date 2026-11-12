import type { ESLint } from 'eslint'
/**
 * oxlint 分工相关：查找使用方的 .oxlintrc.json，以及 oxlint 规则名到 ESLint 规则名的换算。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { tseslint, pluginReactHooks } from './modules.ts'

/**
 * 本包随包发布的 oxlint 配置（手写），路径相对本包自身，安装到任何项目里都存在。
 * 使用方在项目根目录的 .oxlintrc.json 里 extends 它。
 */
export const OXLINT_CONFIG_PATH = fileURLToPath(new URL('../oxlintrc.json', import.meta.url))

const OXLINT_CONFIG_NAME = '.oxlintrc.json'

/**
 * 从 `directory` 开始逐级向上查找 .oxlintrc.json，返回最近的一个；找不到时返回 undefined。
 * 与 oxlint 自己找配置的方式一致：在子目录里运行 oxlint 时，用的也是最近的上级配置。
 */
export function findOxlintConfig(directory: string): string | undefined {
  let current = path.resolve(directory)
  for (;;) {
    const file = path.join(current, OXLINT_CONFIG_NAME)
    if (existsSync(file)) return file
    const parent = path.dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

/**
 * 确定 ESLint 要对照的 oxlint 配置：显式传入的路径优先，否则从 `tsconfigRootDir` 向上查找。
 * ESLint 必须读 oxlint 实际使用的那份配置（使用方的，可能在包的规则上增删过），
 * 才能准确关闭 oxlint 已经在执行的规则。
 */
export function resolveOxlintConfig(option: string | true, tsconfigRootDir: string): string {
  if (typeof option === 'string') return path.resolve(tsconfigRootDir, option)
  const found = findOxlintConfig(tsconfigRootDir)
  if (found) return found
  throw new Error(
    `@ruleo/eslint-config：从 ${tsconfigRootDir} 向上没有找到 ${OXLINT_CONFIG_NAME}。` +
      `在项目根目录创建它并 extends 本包的配置：{ "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"] }；` +
      `不使用 oxlint 时传 oxlint: false。`,
  )
}

/** oxlint 插件前缀 → ESLint 插件前缀 */
const PREFIX_MAP: Record<string, string> = {
  eslint: '',
  typescript: '@typescript-eslint',
}

/** oxlint 把 react-hooks 的规则放在 `react` 插件下（如 `react/rules-of-hooks`） */
const REACT_HOOKS_RULES = new Set(Object.keys(pluginReactHooks.rules))

/**
 * typescript-eslint 的"扩展规则"（与核心规则同名，如 `@typescript-eslint/no-unused-vars`）。
 * oxlint 的核心规则本身支持 TS 语法，一条 `no-unused-vars` 同时对应 ESLint 中的两个规则名。
 */
// tseslint.plugin 的类型声明里没有 rules 字段，运行时是有的
const TS_EXTENSION_RULES = new Set(Object.keys((tseslint.plugin as ESLint.Plugin).rules ?? {}))

/**
 * oxlint 规则名 → 它在 ESLint 中对应的规则名（可能不止一个）：
 * - `typescript/no-explicit-any` → `@typescript-eslint/no-explicit-any`
 * - `react/rules-of-hooks`       → `react-hooks/rules-of-hooks`
 * - `no-unused-vars`             → `no-unused-vars` + `@typescript-eslint/no-unused-vars`
 */
export function toEslintRuleNames(name: string): string[] {
  const index = name.indexOf('/')
  const prefix = index === -1 ? 'eslint' : name.slice(0, index)
  const rule = index === -1 ? name : name.slice(index + 1)

  if (prefix === 'react' && REACT_HOOKS_RULES.has(rule)) return [`react-hooks/${rule}`]
  const mapped = PREFIX_MAP[prefix] ?? prefix
  if (mapped === '') {
    return TS_EXTENSION_RULES.has(rule) ? [rule, `@typescript-eslint/${rule}`] : [rule]
  }
  return [`${mapped}/${rule}`]
}
