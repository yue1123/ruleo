/**
 * lint 配置测试的共用工具：真实运行 oxlint / ESLint，或计算每个文件实际生效的规则。
 */
import type { Linter } from 'eslint'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { builtinRules } from 'eslint/use-at-your-own-risk'
import picomatch from 'picomatch'
import {
  defineConfig,
  OXLINT_CONFIG_PATH,
  readOxlintConfig,
  toEslintRuleNames,
} from '../src/index.ts'

export const FIXTURES_DIR = fileURLToPath(new URL('fixtures', import.meta.url))
const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
const OXLINT_BIN = path.join(PKG_ROOT, 'node_modules/.bin/oxlint')
const OXLINT_CONFIG_DIR = path.dirname(OXLINT_CONFIG_PATH)

export type Tool = 'eslint' | 'oxlint'

/** 字符串排序的比较函数 */
export const byText = (a: string, b: string): number => a.localeCompare(b)

export interface Diagnostic {
  tool: Tool
  rule: string
  line: number
}

// ---------- 真实运行 ----------

/** @param isOxlintSplit 是否与 oxlint 分工（关闭 oxlint 负责的规则） */
function createEslint(isOxlintSplit: boolean): ESLint {
  return new ESLint({
    cwd: FIXTURES_DIR,
    overrideConfigFile: true,
    overrideConfig: defineConfig({
      tsconfigRootDir: FIXTURES_DIR,
      react: true,
      vue: true,
      oxlint: isOxlintSplit,
    }),
    ignore: false,
  })
}

/** 用分工后的 ESLint 配置（oxlint 负责的规则已关闭）检查文件 */
export async function runEslint(file: string): Promise<Diagnostic[]> {
  const [result] = await createEslint(true).lintFiles([file])
  return (result?.messages ?? []).map((m) => ({
    tool: 'eslint',
    rule: m.ruleId ?? `<fatal: ${m.message}>`,
    line: m.line,
  }))
}

interface OxlintJson {
  diagnostics: { code?: string; message: string; labels: { span: { line: number } }[] }[]
}

/** oxlint 输出的 `typescript(no-explicit-any)` → ESLint 规则名 `@typescript-eslint/no-explicit-any` */
export function oxlintCodeToEslintRule(code: string): string {
  const match = /^(?<plugin>[\w-]+)\((?<rule>[\w-]+)\)$/.exec(code)
  if (!match?.groups) return code
  const plugin = match.groups.plugin!.replace(/^eslint-plugin-/, '')
  return toEslintRuleNames(`${plugin}/${match.groups.rule}`)[0]!
}

/** 用仓库根目录的 .oxlintrc.json 真实运行 oxlint */
export function runOxlint(file: string): Diagnostic[] {
  const { stdout, stderr } = spawnSync(
    OXLINT_BIN,
    ['--format', 'json', '-c', OXLINT_CONFIG_PATH, file],
    { cwd: FIXTURES_DIR, encoding: 'utf8' },
  )
  if (!stdout) throw new Error(`oxlint 没有输出：${stderr}`)
  const json = JSON.parse(stdout) as OxlintJson
  return json.diagnostics.map((d) => ({
    tool: 'oxlint',
    rule: d.code ? oxlintCodeToEslintRule(d.code) : `<fatal: ${d.message}>`,
    line: d.labels[0]?.span.line ?? 0,
  }))
}

// ---------- 计算每个文件实际生效的规则 ----------

type RuleEntry = Linter.RuleEntry

export function isEnabled(entry: RuleEntry | undefined): boolean {
  const severity = Array.isArray(entry) ? entry[0] : entry
  return ![undefined, 'off', 0].includes(severity)
}

/** ESLint 对某个文件实际启用的规则（文件不需要真实存在） */
export async function eslintRulesForFile(
  file: string,
  isOxlintSplit: boolean,
): Promise<Record<string, RuleEntry>> {
  const config = (await createEslint(isOxlintSplit).calculateConfigForFile(
    path.join(FIXTURES_DIR, file),
  )) as Linter.Config | undefined
  const enabled: Record<string, RuleEntry> = {}
  const entries = Object.entries(config?.rules ?? {})
  for (const [rule, entry] of entries) {
    if (entry !== undefined && isEnabled(entry)) enabled[rule] = entry
  }
  return enabled
}

function requiredOxlintPlugin(oxlintRule: string): string | undefined {
  const index = oxlintRule.indexOf('/')
  if (index === -1 || oxlintRule.startsWith('eslint/')) return undefined
  return oxlintRule.slice(0, index)
}

/** oxlint 中的一条规则，及它在 ESLint 中对应的规则名 */
export interface OxlintRule {
  name: string
  eslintNames: string[]
  entry: RuleEntry
}

/**
 * 模拟 oxlint 对某个文件实际启用的规则。
 * oxlint 的 --print-config 不能按文件解析，所以这里按 oxlint 的语义计算：
 * - overrides 的 files 用 picomatch 匹配，并关闭 extglob（oxlint 不支持 extglob）
 * - 规则所属插件必须在顶层或匹配到的 override 中启用，否则 oxlint 不会执行
 */
export function oxlintRulesForFile(file: string): OxlintRule[] {
  const config = readOxlintConfig()
  if (!config) throw new Error(`找不到 ${OXLINT_CONFIG_PATH}，先运行 pnpm lint:sync`)
  const relative = path.relative(OXLINT_CONFIG_DIR, path.join(FIXTURES_DIR, file))

  const plugins = new Set(config.plugins)
  let rules: Record<string, RuleEntry> = { ...config.rules }
  const overrides = config.overrides ?? []
  for (const override of overrides) {
    if (!picomatch.isMatch(relative, override.files, { noextglob: true, dot: true })) continue
    const overridePlugins = override.plugins ?? []
    for (const plugin of overridePlugins) plugins.add(plugin)
    rules = { ...rules, ...override.rules }
  }

  return Object.entries(rules)
    .filter(([name, entry]) => {
      const plugin = requiredOxlintPlugin(name)
      return isEnabled(entry) && (!plugin || plugins.has(plugin))
    })
    .map(([name, entry]) => ({ name, eslintNames: toEslintRuleNames(name), entry }))
}

/** 在源配置中找到这条 oxlint 规则对应的 ESLint 规则名（扩展规则可能对应多个名字中的一个） */
export function matchSourceRule(
  rule: OxlintRule,
  source: Record<string, RuleEntry>,
): string | undefined {
  return rule.eslintNames.find((name) => Object.hasOwn(source, name))
}

// ---------- 代表性文件：覆盖 globs.ts 中每一类文件 ----------

/** 第 2、3 层测试使用的虚拟文件路径（相对 fixtures 目录，不需要真实存在） */
export const REPRESENTATIVE_FILES = {
  ts: 'src/example.ts',
  tsx: 'src/Example.tsx',
  vue: 'src/Example.vue',
  js: 'src/example.js',
  dts: 'src/example.d.ts',
  cjs: 'example.cjs',
  test: 'src/example.test.ts',
  config: 'vite.config.ts',
  vitepress: '.vitepress/config.ts',
  script: 'scripts/example.ts',
} as const

/** 统一严重级别写法：ESLint 解析后是数字，oxlint 配置里是字符串 */
export function normalizeEntry(entry: RuleEntry): { severity: string; options: unknown[] } {
  const [severity, ...options] = Array.isArray(entry) ? entry : [entry]
  const names: Record<string, string> = { '0': 'off', '1': 'warn', '2': 'error' }
  return { severity: names[String(severity)] ?? String(severity), options }
}

// ---------- 规则默认选项 ----------

interface RuleDefinition {
  meta?: { defaultOptions?: unknown[] }
}

/** 所有规则定义（核心规则 + 配置中注册的插件规则），用于读取 meta.defaultOptions */
const RULE_INDEX = buildRuleIndex()

function buildRuleIndex(): Map<string, RuleDefinition> {
  const index = new Map<string, RuleDefinition>(builtinRules)
  const configs = defineConfig({ tsconfigRootDir: PKG_ROOT, react: true, vue: true, oxlint: false })
  for (const config of configs) {
    const plugins = Object.entries(config.plugins ?? {})
    for (const [prefix, plugin] of plugins) {
      const rules = Object.entries(plugin.rules ?? {})
      for (const [name, rule] of rules) index.set(`${prefix}/${name}`, rule as RuleDefinition)
    }
  }
  return index
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function deepMerge(base: unknown, override: unknown): unknown {
  if (override === undefined) return base
  if (!isPlainObject(base) || !isPlainObject(override)) return override
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) result[key] = deepMerge(base[key], value)
  return result
}

/**
 * 按 ESLint 的方式把 meta.defaultOptions 合并进规则选项。
 * ESLint 解析出的配置已经合并了默认值，oxlint 配置里只有显式声明的选项，比较前要先对齐。
 */
export function withDefaultOptions(rule: string, options: unknown[]): unknown[] {
  const defaults = RULE_INDEX.get(rule)?.meta?.defaultOptions ?? []
  const length = Math.max(defaults.length, options.length)
  return Array.from({ length }, (_, index) => deepMerge(defaults[index], options[index]))
}

/** 与键顺序无关的结构比较 */
export function isSameValue(a: unknown, b: unknown): boolean {
  const sortKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map((item) => sortKeys(item))
    if (!isPlainObject(value)) return value
    return Object.fromEntries(
      Object.keys(value)
        .toSorted(byText)
        .map((key) => [key, sortKeys(value[key])]),
    )
  }
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))
}
