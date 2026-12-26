/**
 * 规则目录：文档站「Lint 规则」页规则列表的数据来源。
 *
 * 直接从规则配置计算（和规则快照用的是同一个函数 effectiveRulesForFile），不手写任何规则列表，
 * 所以新增、删除、修改规则后重新构建文档，页面就会同步变化。
 * rule-catalog.test.ts 保证 REPRESENTATIVE_FILES 覆盖了配置中每个 glob 下的所有规则，
 * 并且每条规则都有中文说明（rule-descriptions.zh.json）。
 */

import { readFileSync } from 'node:fs'

import type { Tool, EffectiveRule } from './helpers.ts'

import { ruleMeta, REPRESENTATIVE_FILES, effectiveRulesForFile } from './helpers.ts'

/**
 * 规则说明的中文翻译。同时记下翻译时的英文原文：
 * 插件升级改了说明、或新增了规则时，测试会列出需要（重新）翻译的条目。
 * 插件没有写英文说明的规则（`meta.docs.description` 为空，如 vuejs-accessibility），条目里不写 `en`，按规则文档写中文。
 */
const DESCRIPTIONS_ZH_PATH = new URL('rule-descriptions.zh.json', import.meta.url)

export type DescriptionTranslations = Record<string, { en?: string; zh: string }>

export function readDescriptionTranslations(): DescriptionTranslations {
  return JSON.parse(readFileSync(DESCRIPTIONS_ZH_PATH, 'utf8')) as DescriptionTranslations
}

type FileKindId = keyof typeof REPRESENTATIVE_FILES

/** 每类代表性文件在页面上的名字 */
const FILE_KIND_LABELS: Record<FileKindId, string> = {
  ts: 'TS',
  tsx: 'TSX',
  vue: 'Vue',
  vuePage: 'Vue 页面',
  vueComponent: 'Vue 组件',
  js: 'JS',
  dts: '.d.ts',
  cjs: 'CJS',
  test: '测试',
  mock: '接口 mock',
  config: '工具配置',
  stylelintConfig: 'Stylelint 配置',
  vitepress: 'VitePress 配置',
  vitepressData: 'VitePress 数据加载器',
  vitepressPaths: 'VitePress 动态路由',
  script: '脚本',
}

interface FileKind {
  id: FileKindId
  label: string
  /** 代表性文件路径，如 src/example.ts */
  file: string
}

/** 一组文件类型上相同的规则设置 */
interface RuleUsage {
  kinds: FileKindId[]
  tool: Tool
  severity: string
  options: unknown[]
}

interface CatalogRule {
  name: string
  /** 插件前缀，核心规则为 eslint */
  plugin: string
  url: string | undefined
  /** 规则自带的英文说明 */
  description: string | undefined
  /** 中文说明；英文原文变化后视为过期，为 undefined */
  descriptionZh: string | undefined
  fixable: boolean
  hasSuggestions: boolean
  deprecated: boolean
  usages: RuleUsage[]
}

export interface RuleCatalog {
  kinds: FileKind[]
  rules: CatalogRule[]
}

/** `@typescript-eslint/no-explicit-any` → `@typescript-eslint`，`eqeqeq` → `eslint` */
function pluginOf(rule: string): string {
  const index = rule.lastIndexOf('/')
  return index === -1 ? 'eslint' : rule.slice(0, index)
}

const usageKey = (rule: EffectiveRule) => JSON.stringify([rule.tool, rule.severity, rule.options])

/** 计算每类代表性文件最终生效的规则，按规则名汇总 */
export async function buildRuleCatalog(): Promise<RuleCatalog> {
  const kinds = (Object.entries(REPRESENTATIVE_FILES) as [FileKindId, string][]).map(
    ([id, file]) => ({ id, label: FILE_KIND_LABELS[id], file }),
  )

  // 规则名 → (设置 → 用这套设置的文件类型)
  const byRule = new Map<string, Map<string, RuleUsage>>()
  for (const kind of kinds) {
    const effective = await effectiveRulesForFile(kind.file)
    for (const rule of effective) {
      const usages = byRule.get(rule.rule) ?? new Map<string, RuleUsage>()
      byRule.set(rule.rule, usages)
      const key = usageKey(rule)
      const usage = usages.get(key)
      if (usage) {
        usage.kinds.push(kind.id)
      } else {
        const { tool, severity, options } = rule
        usages.set(key, { kinds: [kind.id], tool, severity, options })
      }
    }
  }

  const translations = readDescriptionTranslations()
  const rules = Array.from(byRule, ([name, usages]) => {
    const meta = ruleMeta(name)
    const translation = translations[name]
    return {
      name,
      plugin: pluginOf(name),
      ...meta,
      descriptionZh: translation?.en === meta.description ? translation?.zh : undefined,
      usages: Array.from(usages.values(), (usage) => usage),
    }
  }).toSorted((a, b) => a.name.localeCompare(b.name))
  return { kinds, rules }
}
