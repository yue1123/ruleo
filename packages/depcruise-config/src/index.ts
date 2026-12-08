/**
 * 共享的 dependency-cruiser 配置：每个框架一套预设（分层依赖方向 + 禁止循环依赖 + 预设里的其他规则）。
 *
 * 预设定义在 frameworks/（每个框架一个文件），分层由 rules/layers.ts 转成规则，通用规则在 rules/ 下；
 * 每条规则的 comment 就是违规时的报错，写清楚应该怎么改，AI 可以照着报错自行修正。
 */

import type { IConfiguration, IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleName } from './rule-names.ts'
import type { Framework, FrameworkPreset, DefineConfigOptions } from './types.ts'

import { cruiseOptions } from './options.ts'
import { FRAMEWORKS } from './frameworks/index.ts'
import { isInactiveRule } from './rules/define.ts'
import { circularRules } from './rules/circular.ts'
import { applyRuleSettings } from './rule-settings.ts'
import { layerRules, ruleContext } from './rules/layers.ts'

export type { RuleName } from './rule-names.ts'

export type {
  Layer,
  Framework,
  LayerRule,
  RuleLevel,
  RuleContext,
  RuleSetting,
  RuleOverride,
  FrameworkPreset,
  DefineConfigOptions,
} from './types.ts'

export { FRAMEWORKS } from './frameworks/index.ts'

/** 内置规则的名字，用于在 `rules` 里关闭或调整级别、在 `forbidden` 里按名字替换 */
export function ruleNames<F extends Framework>(framework: F): RuleName<F>[] {
  return builtInRules(FRAMEWORKS[framework], 'src').map((rule) => rule.name as RuleName<F>)
}

/** 预设的全部规则：分层 → 循环依赖 → 预设里的其他规则。要靠选项才生效的规则也在里面（见 rules/define.ts 的 inactiveRule） */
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
  const builtIn = builtInRules(preset, sourceDirectory, httpPackage).filter(
    (rule) => !overridden.has(rule.name),
  )
  // 选项没写、不生效的规则：先参与 rules 的校验（写了它的名字不报错），再去掉
  const inactive = new Set(builtIn.filter((rule) => isInactiveRule(rule)).map((rule) => rule.name))
  return {
    forbidden: applyRuleSettings([...builtIn, ...forbidden], rules).filter(
      (rule) => !inactive.has(rule.name),
    ),
    options: { ...cruiseOptions(tsConfig), ...overrides },
  }
}
