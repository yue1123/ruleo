/** 「Lint 规则」页的数据结构：由 .vitepress/loaders/rules.data.ts 在构建时生成 */

export type Tool = 'eslint' | 'oxlint'

export interface DiagnosticView {
  rule: string
  tool: Tool
  message: string
  /** 规则的官方文档 */
  url: string | undefined
  /** 行列从 1 开始，end 不包含 */
  line: number
  column: number
  endLine: number
  endColumn: number
}

/** 一段同色、同报错范围的代码 */
export interface Segment {
  text: string
  /** shiki 的 --shiki-light / --shiki-dark */
  style: Record<string, string>
  /** 覆盖这段代码的报错（diagnostics 的下标） */
  diagnostics: number[]
}

export interface SampleView {
  file: string
  lines: Segment[][]
  diagnostics: DiagnosticView[]
}

export interface RuleReference {
  name: string
  tool: Tool
  url: string | undefined
}

export interface RuleExampleView {
  id: string
  title: string
  category: string
  description: string
  /** 反例触发的规则 */
  rules: RuleReference[]
  bad: SampleView
  good: SampleView
}

export interface FileKindView {
  id: string
  label: string
  /** 代表性文件路径 */
  file: string
}

/** 一组文件类型上相同的规则设置 */
export interface RuleUsageView {
  kinds: string[]
  tool: Tool
  severity: string
  /** 格式化后的选项 JSON，没有选项时为空字符串 */
  options: string
}

export interface CatalogRuleView {
  name: string
  plugin: string
  url: string | undefined
  /** 规则自带的英文说明 */
  description: string | undefined
  /** 中文说明（rule-descriptions.zh.json） */
  descriptionZh: string | undefined
  fixable: boolean
  hasSuggestions: boolean
  deprecated: boolean
  usages: RuleUsageView[]
  /** 包含这条规则的正反例 id */
  examples: string[]
}

export interface RulesData {
  kinds: FileKindView[]
  rules: CatalogRuleView[]
  examples: RuleExampleView[]
}
