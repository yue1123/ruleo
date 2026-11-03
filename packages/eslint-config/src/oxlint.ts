/**
 * oxlint 分工相关：读取生成的 .oxlintrc.json，并把 oxlint 规则名换算成 ESLint 规则名。
 */

import type { Config, Rules } from './types.ts'
import type { ESLint } from 'eslint'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

/** 仓库根目录的 oxlint 配置，由 `pnpm lint:sync` 从本包生成，不要手改 */
export const OXLINT_CONFIG_PATH = fileURLToPath(new URL('../../../.oxlintrc.json', import.meta.url))

export interface OxlintConfigFile {
  plugins?: string[]
  rules?: Rules
  overrides?: { files: string[]; plugins?: string[]; rules?: Rules }[]
}

export function readOxlintConfig(file = OXLINT_CONFIG_PATH): OxlintConfigFile | undefined {
  if (!existsSync(file)) return undefined
  return JSON.parse(readFileSync(file, 'utf8')) as OxlintConfigFile
}

/** oxlint 插件前缀 → ESLint 插件前缀 */
const PREFIX_MAP: Record<string, string> = {
  eslint: '',
  typescript: '@typescript-eslint',
}

/** oxlint 把 react-hooks 的规则放在 `react` 插件下（如 `react/rules-of-hooks`） */
const REACT_HOOKS_RULES = new Set(Object.keys(reactHooks.rules))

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

const isEnabled = (value: Rules[string]) => {
  const severity = Array.isArray(value) ? value[0] : value
  return severity !== 'off' && severity !== 0
}

/** .oxlintrc.json 中所有启用的规则（任意文件范围内），换算成 ESLint 规则名 */
export function readOxlintEnabledRules(file = OXLINT_CONFIG_PATH): string[] {
  const config = readOxlintConfig(file)
  if (!config) return []
  const all = [config.rules ?? {}, ...(config.overrides ?? []).map((o) => o.rules ?? {})]
  const enabled = new Set<string>()
  for (const rules of all) {
    for (const [name, value] of Object.entries(rules)) {
      if (isEnabled(value))
        for (const eslintName of toEslintRuleNames(name)) enabled.add(eslintName)
    }
  }
  return [...enabled]
}

/**
 * 兜底：eslint-plugin-oxlint 之外，再按 .oxlintrc.json 直接关闭 ESLint 中对应的规则。
 * 保证每条规则只由一个工具执行（eslint-plugin-oxlint 会漏掉少数规则，如 no-implied-eval）。
 */
export function oxlintOverlapOff(): Config {
  return {
    name: 'ruleo/oxlint/overlap-off',
    rules: Object.fromEntries(readOxlintEnabledRules().map((rule) => [rule, 'off'])),
  }
}
