/**
 * lint 配置测试的共用工具：真实运行 oxlint / ESLint，或计算每个文件实际生效的规则。
 */
import type { Linter } from 'eslint'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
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
  message: string
  /** 起止位置：行列都从 1 开始，end 不包含（与 ESLint 一致） */
  line: number
  column: number
  endLine: number
  endColumn: number
}

/** 样例中的 `// expect: 规则名`（模板中用 `<!-- expect: 规则名 -->`）标记，作用于下一行 */
export const EXPECT_MARKER = /(?:\/\/|<!--)\s*expect:\s*(?<rules>.+?)\s*(?:-->)?$/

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
    message: m.message,
    line: m.line,
    column: m.column,
    endLine: m.endLine ?? m.line,
    endColumn: m.endColumn ?? m.column + 1,
  }))
}

interface OxlintSpan {
  line: number
  column: number
  /** UTF-8 字节长度 */
  length: number
}

interface OxlintJson {
  diagnostics: { code?: string; message: string; labels: { span: OxlintSpan }[] }[]
}

/** oxlint 只给出起点和字节长度，按源码换算出 ESLint 风格的结束行列 */
function oxlintEnd(lines: string[], span: OxlintSpan): { endLine: number; endColumn: number } {
  let line = span.line
  let column = span.column
  let bytes = span.length
  while (bytes > 0) {
    const text = lines[line - 1]
    if (text === undefined) break
    const char = text[column - 1]
    if (char === undefined) {
      // 跨过换行符
      line += 1
      column = 1
      bytes -= 1
      continue
    }
    bytes -= Buffer.byteLength(char)
    column += 1
  }
  return { endLine: line, endColumn: column }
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
  const lines = readFileSync(path.join(FIXTURES_DIR, file), 'utf8').split('\n')
  return json.diagnostics.map((d) => {
    const span = d.labels[0]?.span ?? { line: 0, column: 0, length: 0 }
    return {
      tool: 'oxlint',
      rule: d.code ? oxlintCodeToEslintRule(d.code) : `<fatal: ${d.message}>`,
      message: d.message,
      line: span.line,
      column: span.column,
      ...oxlintEnd(lines, span),
    }
  })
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

// ---------- 每个文件最终生效的规则（快照和文档共用） ----------

export interface EffectiveRule {
  /** 源配置中的 ESLint 规则名（oxlint 规则也换算成这个名字） */
  rule: string
  tool: Tool
  severity: string
  options: unknown[]
}

/** 某个文件最终生效的每条规则：由谁执行、严重级别、选项（按规则名排序） */
export async function effectiveRulesForFile(file: string): Promise<EffectiveRule[]> {
  const full = await eslintRulesForFile(file, false)
  const eslint = await eslintRulesForFile(file, true)
  const rows = [
    // oxlint 规则用它在源配置中的 ESLint 名字展示，方便和 ESLint 规则放在一起比较
    ...oxlintRulesForFile(file).map(
      (rule) => [matchSourceRule(rule, full) ?? rule.name, 'oxlint', rule.entry] as const,
    ),
    ...Object.entries(eslint).map(([rule, entry]) => [rule, 'eslint', entry] as const),
  ]
  return rows
    .map(([rule, tool, entry]) => ({ rule, tool, ...normalizeEntry(entry) }))
    .toSorted((a, b) => a.rule.localeCompare(b.rule))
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
  vitepressData: '.vitepress/loaders/example.data.ts',
  script: 'scripts/example.ts',
} as const

/** 展开花括号：`a.{ts,tsx}` → `a.ts`、`a.tsx` */
function expandBraces(glob: string): string[] {
  const match = /\{(?<alts>[^{}]*)\}/.exec(glob)
  if (!match?.groups) return [glob]
  const before = glob.slice(0, match.index)
  const after = glob.slice(match.index + match[0].length)
  return match.groups.alts!.split(',').flatMap((alt) => expandBraces(before + alt + after))
}

/**
 * 为配置中出现的每个 `files` glob（展开花括号后的每个分支）造一个匹配它的样例路径。
 * 用来证明 REPRESENTATIVE_FILES 没有漏掉只在某类文件上生效的规则。
 */
export function sampleFilesForConfigGlobs(): string[] {
  const globs = new Set<string>()
  const configs = defineConfig({ tsconfigRootDir: PKG_ROOT, react: true, vue: true, oxlint: false })
  for (const config of configs) {
    const files = (config.files ?? []).flat()
    for (const glob of files) {
      if (typeof glob === 'string') globs.add(glob)
    }
  }
  const samples = [...globs]
    .flatMap((glob) => expandBraces(glob))
    .map((glob) => glob.replaceAll('**', 'src').replaceAll('*', 'example'))
  return [...new Set(samples)].toSorted(byText)
}

/** 统一严重级别写法：ESLint 解析后是数字，oxlint 配置里是字符串 */
export function normalizeEntry(entry: RuleEntry): { severity: string; options: unknown[] } {
  const [severity, ...options] = Array.isArray(entry) ? entry : [entry]
  const names: Record<string, string> = { '0': 'off', '1': 'warn', '2': 'error' }
  return { severity: names[String(severity)] ?? String(severity), options }
}

// ---------- 规则默认选项 ----------

interface RuleDefinition {
  meta?: {
    defaultOptions?: unknown[]
    docs?: { url?: string; description?: string }
    fixable?: string
    hasSuggestions?: boolean
    deprecated?: unknown
  }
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

/** 规则的官方文档链接（来自规则的 meta.docs.url） */
export function ruleDocsUrl(rule: string): string | undefined {
  return RULE_INDEX.get(rule)?.meta?.docs?.url
}

export interface RuleMeta {
  url: string | undefined
  description: string | undefined
  fixable: boolean
  hasSuggestions: boolean
  deprecated: boolean
}

/** 规则定义里的元信息：文档、说明、能否自动修复 */
export function ruleMeta(rule: string): RuleMeta {
  const meta = RULE_INDEX.get(rule)?.meta
  return {
    url: meta?.docs?.url,
    description: meta?.docs?.description,
    fixable: Boolean(meta?.fixable),
    hasSuggestions: Boolean(meta?.hasSuggestions),
    deprecated: Boolean(meta?.deprecated),
  }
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
