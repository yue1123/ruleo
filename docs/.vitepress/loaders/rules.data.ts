/**
 * 构建时数据：「Lint 规则」页的全部规则和正反例。
 *
 * - 全部规则：直接从规则配置计算（与规则快照同一个函数），新增 / 修改规则后重新构建即同步
 * - 正反例：对 packages/eslint-config/test/fixtures/examples/ 真实运行 oxlint + ESLint，
 *   再用 shiki 做语法高亮，切分成带报错范围的代码片段
 */

import type { ThemedToken, BundledLanguage } from 'shiki'

import { defineLoader } from 'vitepress'
import { createHighlighter } from 'shiki'

import type { ExampleSample } from '@ruleo/eslint-config/rule-examples'

import { buildRuleCatalog } from '@ruleo/eslint-config/rule-catalog'
import { buildRuleExamples } from '@ruleo/eslint-config/rule-examples'

import type {
  Segment,
  RulesData,
  SampleView,
  RuleReference,
  DiagnosticView,
  CatalogRuleView,
  RuleExampleView,
} from '../components/rule-explorer/types.ts'

const THEMES = { light: 'github-light', dark: 'github-dark' } as const
const LANGS: BundledLanguage[] = ['ts', 'tsx', 'vue']

declare const data: RulesData
export { data }

interface Range {
  start: number
  end: number
  index: number
}

/** 某条报错在第 lineNo 行覆盖的列范围（0 开始，end 不包含） */
function rangeOnLine(
  d: DiagnosticView,
  lineNo: number,
  text: string,
): Omit<Range, 'index'> | undefined {
  if (lineNo < d.line || lineNo > d.endLine || text.length === 0) return undefined
  const indent = text.length - text.trimStart().length
  // 跨行报错：除起始行外，不给行首缩进画波浪线
  const start = lineNo === d.line ? d.column - 1 : indent
  const end = lineNo === d.endLine ? d.endColumn - 1 : text.length
  // 零宽报错至少标出一个字符
  return { start, end: Math.max(end, start + 1) }
}

/** 按报错范围的边界切开 shiki token，每段记录覆盖它的报错 */
function toSegments(tokens: ThemedToken[], ranges: Range[]): Segment[] {
  const segments: Segment[] = []
  let column = 0
  for (const token of tokens) {
    const style = typeof token.htmlStyle === 'object' ? token.htmlStyle : {}
    const tokenEnd = column + token.content.length
    const cuts = new Set([column, tokenEnd])
    for (const r of ranges) {
      if (r.start > column && r.start < tokenEnd) cuts.add(r.start)
      if (r.end > column && r.end < tokenEnd) cuts.add(r.end)
    }
    const points = [...cuts].toSorted((a, b) => a - b)
    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index]!
      const to = points[index + 1]!
      segments.push({
        text: token.content.slice(from - column, to - column),
        style,
        diagnostics: ranges.filter((r) => r.start <= from && r.end >= to).map((r) => r.index),
      })
    }
    column = tokenEnd
  }
  return segments
}

function formatOptions(options: unknown[]): string {
  return options.length > 0
    ? JSON.stringify(options.length === 1 ? options[0] : options, undefined, 2)
    : ''
}

export default defineLoader({
  // 规则源码、oxlint 配置和例子变化时，开发服务器重新生成数据
  watch: [
    '../../../packages/eslint-config/src/**/*.ts',
    '../../../packages/eslint-config/test/fixtures/examples/**/*',
    '../../../.oxlintrc.json',
    '../../../packages/eslint-config/oxlintrc.json',
  ],
  async load(): Promise<RulesData> {
    const highlighter = await createHighlighter({ themes: Object.values(THEMES), langs: LANGS })

    const toView = (sample: ExampleSample): SampleView => {
      const { tokens } = highlighter.codeToTokens(sample.code, {
        lang: sample.lang as BundledLanguage,
        themes: THEMES,
        defaultColor: false,
      })
      const texts = sample.code.split('\n')
      const lines = tokens.map((lineTokens, index) => {
        const ranges: Range[] = []
        for (const [diagIndex, d] of sample.diagnostics.entries()) {
          const range = rangeOnLine(d, index + 1, texts[index] ?? '')
          if (range) ranges.push({ ...range, index: diagIndex })
        }
        return toSegments(lineTokens, ranges)
      })
      return { file: sample.file, lines, diagnostics: sample.diagnostics }
    }

    const [catalog, rawExamples] = await Promise.all([buildRuleCatalog(), buildRuleExamples()])

    const examples: RuleExampleView[] = rawExamples.map((example) => {
      const rules: RuleReference[] = []
      for (const d of example.bad.diagnostics) {
        if (rules.every((rule) => rule.name !== d.rule)) {
          rules.push({ name: d.rule, tool: d.tool, url: d.url })
        }
      }
      return {
        id: example.id,
        title: example.title,
        category: example.category,
        description: example.description,
        rules,
        bad: toView(example.bad),
        good: toView(example.good),
      }
    })

    const rules: CatalogRuleView[] = catalog.rules.map((rule) => ({
      ...rule,
      usages: rule.usages.map((usage) => ({ ...usage, options: formatOptions(usage.options) })),
      examples: examples
        .filter((example) => example.rules.some((reference) => reference.name === rule.name))
        .map((example) => example.id),
    }))

    return { kinds: catalog.kinds, rules, examples }
  },
})
