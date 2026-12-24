/**
 * 第 2 层：分工一致性检查。
 *
 * ESLint 配置是规则的来源；oxlint 按手写的 oxlintrc.json 先跑一批规则，
 * ESLint 再用 eslint-plugin-oxlint 关掉这批规则。对每类代表性文件：
 *   A = 完整规则集（不分工时 ESLint 启用的规则）
 *   B = 分工后 ESLint 启用的规则
 *   C = oxlint 对该文件实际启用的规则
 * 断言：
 * - B ∩ C = ∅：没有规则被两个工具重复执行
 * - A ⊆ B ∪ C：ESLint 关掉的规则确实有 oxlint 在执行，没有丢失
 * - C 中的规则若在 A 里，严重级别和选项与 A 一致（比较前先补上 ESLint 规则的 meta.defaultOptions）
 * - C 中没有 ESLint 配置显式关闭的规则
 *
 * 后两条失败时，在 oxlintrc.json 里把这条规则设为 "off"（交给 ESLint 按配置执行）即可。
 * C 中不属于 A 的规则是 oxlint 额外带来的（如 `oxc/*`），允许存在，记录在规则快照里。
 *
 * 一条 oxlint 规则可能对应多个 ESLint 规则名（如 `no-unused-vars` 也覆盖 `@typescript-eslint/no-unused-vars`），
 * 见 src/rule-identity.ts（独立于 eslint-plugin-oxlint 的对照实现）。oxlint 的 react 规则在 @eslint-react 里另有同类规则（名字不同），
 * 对应关系登记在 src/rule-identity.ts 的等价规则表，算作同一条规则。
 */

import { it, expect, describe } from 'vitest'

import {
  isSameValue,
  normalizeEntry,
  matchSourceRule,
  eslintRulesForFile,
  oxlintRulesForFile,
  withDefaultOptions,
  REPRESENTATIVE_FILES,
  eslintDisabledRulesForFile,
} from './helpers.ts'

describe.each(Object.entries(REPRESENTATIVE_FILES))('%s（%s）', (_kind, file) => {
  it('每条规则恰好由一个工具执行', async () => {
    const full = await eslintRulesForFile(file, false)
    const eslint = await eslintRulesForFile(file, true)
    const oxlint = oxlintRulesForFile(file)
    const coveredByOxlint = new Set(
      oxlint.flatMap((rule) => [...rule.eslintNames, ...(rule.equivalents ?? [])]),
    )

    const duplicated = Object.keys(eslint).filter((rule) => coveredByOxlint.has(rule))
    const missing = Object.keys(full).filter(
      (rule) => !Object.hasOwn(eslint, rule) && !coveredByOxlint.has(rule),
    )

    expect(
      duplicated,
      '两个工具重复执行的规则。oxlint 新支持的插件规则名写法和 ESLint 一侧不同时，在 src/rule-identity.ts 的 eslintNamesOf 里补上换算',
    ).toEqual([])
    expect(
      missing,
      '分工后丢失的规则（两个工具都没执行）。在 oxlintrc.json 的 overrides 里关 typescript-eslint / react-hooks 的规则要用 ESLint 一侧的名字（@typescript-eslint/xxx、react-hooks/xxx），' +
        '写成 oxlint 的名字（xxx、typescript/xxx、react/xxx）时 ESLint 不会接手；名字没写错的话，是 src/rule-identity.ts 的 eslintNamesOf 缺这个插件的换算',
    ).toEqual([])
  })

  it('oxlint 执行的 react 规则都核对过 @eslint-react 里有没有重复', () => {
    const unchecked = oxlintRulesForFile(file)
      .filter((rule) => rule.eslintNames[0]?.startsWith('react/'))
      .filter((rule) => rule.equivalents === undefined)
      .map((rule) => rule.name)
    expect(
      unchecked,
      '在 src/rule-identity.ts 的等价规则表里登记：@eslint-react 里查同一个问题的规则，没有就写空数组',
    ).toEqual([])
  })

  it('oxlint 执行的规则与 ESLint 配置不冲突', async () => {
    const full = await eslintRulesForFile(file, false)
    const disabled = await eslintDisabledRulesForFile(file)
    const mismatched = []
    const disabledInSource = []
    for (const rule of oxlintRulesForFile(file)) {
      const sourceName = matchSourceRule(rule, full)
      if (!sourceName) {
        if (rule.eslintNames.some((name) => disabled.has(name))) disabledInSource.push(rule.name)
        continue
      }
      const oxlint = normalizeEntry(rule.entry)
      const source = normalizeEntry(full[sourceName]!)
      const oxlintOptions = withDefaultOptions(sourceName, oxlint.options)
      if (oxlint.severity !== source.severity || !isSameValue(oxlintOptions, source.options)) {
        mismatched.push({ rule: sourceName, oxlint: { ...oxlint, options: oxlintOptions }, source })
      }
    }
    expect(
      mismatched,
      '级别或选项与 ESLint 配置不一致，在 oxlintrc.json 里设为 "off" 交给 ESLint；oxlintrc.json 里带着选项交给 oxlint 的规则，把选项改成和 ESLint 配置一样',
    ).toEqual([])
    expect(
      disabledInSource,
      'ESLint 配置显式关闭了这些规则，在 oxlintrc.json 里也设为 "off"',
    ).toEqual([])
  })
})
