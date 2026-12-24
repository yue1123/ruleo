/**
 * 规则目录（文档站「Lint 规则」页的规则列表）与规则配置保持同步。
 *
 * 1. REPRESENTATIVE_FILES 足够：为配置中每个 `files` glob 造一个样例路径，
 *    它上面生效的每种「规则 + 执行者 + 级别 + 选项」都必须出现在某个代表性文件上。
 *    新增了只作用于某类文件的规则（新 glob）却没加代表性文件时，这里会失败。
 * 2. 目录完整：目录中的规则 = 所有代表性文件上生效的规则，每种设置都在。
 * 3. 正反例里出现的规则都在目录中。
 * 4. 每条规则都有中文说明，且翻译时的英文原文与插件当前的说明一致。
 *    插件没写英文说明的规则，由 ESLint 执行的也要有中文说明（只由 oxlint 执行的规则 ESLint 读不到元数据，不要求）。
 * 5. 格式类规则只有登记过的那几条（格式交给 Prettier）。
 */

import { it, expect, describe } from 'vitest'

import type { EffectiveRule } from './helpers.ts'

import { buildRuleExamples } from './rule-examples.ts'
import { buildRuleCatalog, readDescriptionTranslations } from './rule-catalog.ts'
import {
  byText,
  isLayoutRule,
  REPRESENTATIVE_FILES,
  effectiveRulesForFile,
  sampleFilesForConfigGlobs,
} from './helpers.ts'

/**
 * 格式交给 Prettier，lint 里不开格式类规则（规则的 `meta.type` 是 `layout`）：两个工具管同一件事，
 * 改一处要两边对齐，格式问题还会混在真正的报错里。下面是例外，每条写明为什么 Prettier 代替不了它。
 */
const LAYOUT_RULES_ALLOWED: Record<string, string> = {
  'antfu/consistent-chaining': '一条链式调用里的换行要一致；Prettier 排出来的结果满足它，不会打架',
  'import/newline-after-import': 'import 和后面的代码之间空一行：Prettier 不增加空行',
  'jsdoc/check-alignment': 'JSDoc 每行的星号对齐：Prettier 不改注释的内容',
  'unicorn/no-leading-empty-lines':
    'unicorn recommended 自带：文件开头不留空行，和 Prettier 的结果一致',
  'unicorn/switch-case-braces': 'case 子句加不加花括号：增删的是语法结构，Prettier 不做',
  'unicorn/switch-case-break-position':
    'break 写在 case 的花括号里面还是外面：挪的是语句，Prettier 不做',
  'vue/define-macros-order': 'defineProps、defineEmits 等的先后顺序：Prettier 不调整语句顺序',
  'vue/first-attribute-linebreak':
    'eslint-plugin-vue recommended 自带（warn），Prettier 排出来的结果满足它的默认选项，不会打架',
  'vue/html-comment-content-newline': '模板注释里的换行：Prettier 不改注释的内容',
  'vue/html-comment-content-spacing': '模板注释里的空格：Prettier 不改注释的内容',
  'vue/padding-line-between-blocks':
    '<script>、<template>、<style> 之间空一行：Prettier 不增加空行',
  'vue/v-for-delimiter-style': 'v-for 统一写 in：Prettier 不改关键字',
  // 下面五条改的是类名字符串的内容，Prettier 不改字符串（没有装 Tailwind 的 Prettier 插件，原因见 src/frameworks/tailwind.ts）
  'better-tailwindcss/enforce-canonical-classes': '类名统一成规范写法',
  'better-tailwindcss/enforce-consistent-class-order': '类名排序',
  'better-tailwindcss/no-deprecated-classes': 'v3 的旧类名',
  'better-tailwindcss/no-duplicate-classes': '重复的类名',
  'better-tailwindcss/no-unnecessary-whitespace': '类名之间多余的空格',
}

function variantKey(rule: EffectiveRule) {
  return `${rule.rule}  ${rule.tool}  ${rule.severity}  ${JSON.stringify(rule.options)}`
}

async function representativeVariants(): Promise<Set<string>> {
  const variants = new Set<string>()
  for (const file of Object.values(REPRESENTATIVE_FILES)) {
    const rules = await effectiveRulesForFile(file)
    for (const rule of rules) variants.add(variantKey(rule))
  }
  return variants
}

describe('规则目录与配置同步', () => {
  it('代表性文件覆盖了配置中每个 glob 下的所有规则设置', async () => {
    const covered = await representativeVariants()
    const samples = sampleFilesForConfigGlobs()
    expect(samples.length).toBeGreaterThan(0)

    const missing: string[] = []
    for (const file of samples) {
      const rules = await effectiveRulesForFile(file)
      for (const rule of rules) {
        if (!covered.has(variantKey(rule))) missing.push(`${file}: ${variantKey(rule)}`)
      }
    }
    expect(
      missing,
      '这些规则设置没有出现在任何代表性文件上，请在 test/helpers.ts 的 REPRESENTATIVE_FILES 中补一个对应的文件',
    ).toEqual([])
  })

  it('目录包含每个代表性文件上生效的每条规则及其设置', async () => {
    const catalog = await buildRuleCatalog()
    const fromCatalog = catalog.rules.flatMap((rule) =>
      rule.usages.flatMap((usage) =>
        usage.kinds.map((kind) => {
          const variant = { rule: rule.name, ...usage }
          return `${REPRESENTATIVE_FILES[kind]}  ${variantKey(variant)}`
        }),
      ),
    )
    const expected: string[] = []
    for (const file of Object.values(REPRESENTATIVE_FILES)) {
      const rules = await effectiveRulesForFile(file)
      for (const rule of rules) {
        expected.push(`${file}  ${variantKey(rule)}`)
      }
    }
    expect(fromCatalog.toSorted(byText)).toEqual(expected.toSorted(byText))
  })

  // 和 rule-examples.test.ts 一样逐个真实 lint 全部例子文件：pnpm verify 里和其他包的测试并行时会超过默认的 30 秒
  it('正反例中出现的规则都在目录中', async () => {
    const catalog = await buildRuleCatalog()
    const names = new Set(catalog.rules.map((rule) => rule.name))
    const examples = await buildRuleExamples()
    const unknown = examples.flatMap((example) =>
      example.bad.diagnostics
        .filter((d) => !names.has(d.rule))
        .map((d) => `${example.id}: ${d.rule}`),
    )
    expect(unknown).toEqual([])
  }, 90_000)

  it('每条规则都有中文说明，且没有多余或过期的翻译', async () => {
    const catalog = await buildRuleCatalog()
    const translations = readDescriptionTranslations()
    const names = new Set(catalog.rules.map((rule) => rule.name))
    // 缺失或过期的条目：直接给出当前英文原文，补到 rule-descriptions.zh.json 里
    const outdated = catalog.rules
      .filter(
        (rule) =>
          rule.descriptionZh === undefined &&
          (rule.description !== undefined || rule.usages.some((usage) => usage.tool === 'eslint')),
      )
      .map((rule) => ({
        rule: rule.name,
        en: rule.description ?? '（插件没有英文说明，按规则文档写，条目里不写 en）',
        zh: translations[rule.name]?.zh,
      }))
    const extra = Object.keys(translations).filter((name) => !names.has(name))
    expect(
      outdated,
      '这些规则缺少中文说明或英文原文已变化，请更新 test/rule-descriptions.zh.json',
    ).toEqual([])
    expect(
      extra,
      '这些翻译对应的规则已不在规则集中，请从 test/rule-descriptions.zh.json 删除',
    ).toEqual([])
  })

  it('格式类规则只有登记过的这些', async () => {
    const catalog = await buildRuleCatalog()
    const enabled = catalog.rules.map((rule) => rule.name).filter((name) => isLayoutRule(name))
    const allowed = Object.keys(LAYOUT_RULES_ALLOWED)
    expect(
      enabled.filter((name) => !allowed.includes(name)),
      '这些是格式类规则（meta.type 是 layout），格式交给 Prettier：在 src/ 里关掉它们。Prettier 代替不了、确实要开的，登记进本文件的 LAYOUT_RULES_ALLOWED 并写原因',
    ).toEqual([])
    expect(
      allowed.filter((name) => !enabled.includes(name)),
      '这些规则已经不在规则集里（或不再是格式类），从 LAYOUT_RULES_ALLOWED 删掉',
    ).toEqual([])
  })
})
