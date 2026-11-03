/**
 * 第 2 层：完整性检查。
 *
 * 对每类代表性文件：
 *   A = 完整规则集（不分工时 ESLint 启用的规则）
 *   B = 分工后 ESLint 启用的规则
 *   C = oxlint 对该文件实际启用的规则
 * 断言 B ∩ C = ∅（不重复）且 B ∪ C = A（不丢失），并且 oxlint 的严重级别和选项与源配置一致
 * （比较选项前先补上 ESLint 规则的 meta.defaultOptions）。
 *
 * 一条 oxlint 规则可能对应多个 ESLint 规则名（如 `no-unused-vars` 也覆盖 `@typescript-eslint/no-unused-vars`），
 * 见 src/oxlint.ts 的 toEslintRuleNames。
 */
import { describe, expect, it } from 'vitest'
import {
  eslintRulesForFile,
  isSameValue,
  matchSourceRule,
  normalizeEntry,
  oxlintRulesForFile,
  REPRESENTATIVE_FILES,
  withDefaultOptions,
} from './helpers.ts'

describe.each(Object.entries(REPRESENTATIVE_FILES))('%s（%s）', (_kind, file) => {
  it('每条规则恰好由一个工具执行', async () => {
    const full = await eslintRulesForFile(file, false)
    const eslint = await eslintRulesForFile(file, true)
    const oxlint = oxlintRulesForFile(file)
    const coveredByOxlint = new Set(oxlint.flatMap((rule) => rule.eslintNames))

    const duplicated = Object.keys(eslint).filter((rule) => coveredByOxlint.has(rule))
    const missing = Object.keys(full).filter(
      (rule) => !Object.hasOwn(eslint, rule) && !coveredByOxlint.has(rule),
    )
    const unexpected = [
      ...Object.keys(eslint).filter((rule) => !Object.hasOwn(full, rule)),
      ...oxlint.filter((rule) => !matchSourceRule(rule, full)).map((rule) => rule.name),
    ]

    expect(duplicated, '两个工具重复执行的规则').toEqual([])
    expect(missing, '分工后丢失的规则（两个工具都没执行）').toEqual([])
    expect(unexpected, '源配置中没有、却被执行的规则').toEqual([])
  })

  it('oxlint 的严重级别和选项与源配置一致', async () => {
    const full = await eslintRulesForFile(file, false)
    const mismatched = []
    for (const rule of oxlintRulesForFile(file)) {
      const sourceName = matchSourceRule(rule, full)
      if (!sourceName) continue
      const oxlint = normalizeEntry(rule.entry)
      const source = normalizeEntry(full[sourceName]!)
      const oxlintOptions = withDefaultOptions(sourceName, oxlint.options)
      if (oxlint.severity !== source.severity || !isSameValue(oxlintOptions, source.options)) {
        mismatched.push({ rule: sourceName, oxlint: { ...oxlint, options: oxlintOptions }, source })
      }
    }
    expect(mismatched).toEqual([])
  })
})
