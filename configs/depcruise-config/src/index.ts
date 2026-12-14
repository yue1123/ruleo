/**
 * 共享的 dependency-cruiser 配置：每个框架一套预设（分层依赖方向 + 禁止循环依赖 + 预设里的其他规则）。
 *
 * 预设定义在 frameworks/（每个框架一个文件），分层由 rules/layers.ts 转成规则，通用规则在 rules/ 下；
 * 每条规则的 comment 就是违规时的报错，写清楚应该怎么改，AI 可以照着报错自行修正。
 */

import type { IConfiguration, IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleName } from './rule-names.ts'
import type { Framework, RuleSetting, FrameworkPreset, DefineConfigOptions } from './types.ts'

import { builtInOptions } from './options.ts'
import { trimDirectory } from './patterns.ts'
import { rememberOrigin } from './describe.ts'
import { FRAMEWORKS } from './frameworks/index.ts'
import { circularRules } from './rules/circular.ts'
import { applyRuleSettings } from './rule-settings.ts'
import { layerRules, ruleContext } from './rules/layers.ts'

export type { RuleName } from './rule-names.ts'

export type {
  Layer,
  Framework,
  LayerRule,
  RuleLevel,
  Convention,
  RuleContext,
  RuleSetting,
  RuleOverride,
  FrameworkPreset,
  LayerDescription,
  ConfigDescription,
  ConventionContext,
  DefineConfigOptions,
  ConventionDescription,
} from './types.ts'

export { builtInOptions } from './options.ts'
export { describeConfig } from './describe.ts'
export { FRAMEWORKS } from './frameworks/index.ts'

/** 内置规则的名字，用于在 `rules` 里关闭或调整级别、在 `forbidden` 里按名字替换 */
export function ruleNames<F extends Framework>(framework: F): RuleName<F>[] {
  // 打开所有选项，要写选项才有的规则（如 httpPackage 的 http-package-only-in-api）也列出来
  return builtInRules(FRAMEWORKS[framework], 'src', 'packages/http').map(
    (rule) => rule.name as RuleName<F>,
  )
}

/** 预设的规则：分层 → 循环依赖 → 预设里的其他规则。有的规则要写了对应的选项才有 */
function builtInRules(
  preset: FrameworkPreset,
  sourceDirectory: string,
  httpPackage?: string,
): IForbiddenRuleType[] {
  const context = ruleContext(preset, sourceDirectory, httpPackage)
  return [...layerRules(preset, context), ...circularRules, ...(preset.extraRules?.(context) ?? [])]
}

/**
 * 生成 dependency-cruiser 配置。
 *
 * ```ts
 * // .dependency-cruiser.ts
 * import { defineConfig } from '@ruleo/depcruise-config'
 *
 * export default defineConfig({ framework: 'vue' })
 * ```
 */
export function defineConfig<F extends Framework, const Custom extends string = never>(
  options: DefineConfigOptions<F, Custom>,
): IConfiguration {
  const {
    framework,
    sourceDirectory = 'src',
    tsConfig = 'tsconfig.json',
    httpPackage,
    rules = {},
    forbidden = [],
    options: overrides,
  } = options
  const preset = FRAMEWORKS[framework]
  if (!preset) {
    throw new Error(
      `不支持的 framework：${String(framework)}，可选 ${Object.keys(FRAMEWORKS).join(' / ')}`,
    )
  }
  const overridden = new Set<string | undefined>(forbidden.map((rule) => rule.name))
  const builtIn = builtInRules(preset, sourceDirectory, httpPackage)
  const builtInNames = new Set(builtIn.map((rule) => rule.name))
  const merged = [...builtIn.filter((rule) => !overridden.has(rule.name)), ...forbidden]
  // 校验规则名用全部内置规则名：没写选项、因而没有的规则（如 http-package-only-in-api），rules 里写它不报错
  const knownNames = [...ruleNames(framework), ...forbidden.map((rule) => rule.name)]
  const config: IConfiguration = {
    forbidden: applyRuleSettings(merged, rules, knownNames),
    options: { ...builtInOptions({ sourceDirectory, tsConfig }), ...overrides },
  }
  // 配置里看不出用的是哪个预设，记下来给 describeConfig 用
  rememberOrigin(config, {
    framework,
    sourceDirectory: trimDirectory(sourceDirectory),
    httpPackage: httpPackage === undefined ? undefined : trimDirectory(httpPackage),
    replaced: new Set(
      builtIn.flatMap((rule) =>
        rule.name !== undefined && overridden.has(rule.name) ? [rule.name] : [],
      ),
    ),
    excepted: new Set(
      Object.entries<RuleSetting | undefined>(rules).flatMap(([name, setting]) => {
        if (typeof setting !== 'object') return []
        const { from = [], to = [] } = setting.exclude ?? {}
        return from.length > 0 || to.length > 0 ? [name] : []
      }),
    ),
    added: forbidden.flatMap((rule) => (builtInNames.has(rule.name) ? [] : [rule.name])),
  })
  return config
}
