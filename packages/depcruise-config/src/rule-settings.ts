import type { IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleLevel, RuleSetting } from './types.ts'

/** 规则里 from / to 的限制条件，只用到 pathNot */
interface Restriction {
  pathNot?: string | string[]
}

/** 把例外追加到已有的 pathNot 后面：内置的例外保留，新的跟在后面 */
function withPathNot<T extends Restriction>(restriction: T, extra: readonly string[] = []): T {
  if (extra.length === 0) return restriction
  const existing = restriction.pathNot
  const base = existing === undefined ? [] : [existing].flat()
  return { ...restriction, pathNot: [...base, ...extra] }
}

/** 正则写错时在这里报出来，而不是等 depcruise 运行时报一个看不出是哪条规则的错 */
function assertPatterns(name: string, side: string, patterns: readonly string[] = []): void {
  for (const pattern of patterns) {
    try {
      new RegExp(pattern).test('')
    } catch {
      throw new Error(`rules['${name}'].exclude.${side} 里的正则写错了：${pattern}`)
    }
  }
}

function levelOf(setting: RuleSetting | undefined): RuleLevel | undefined {
  return typeof setting === 'string' ? setting : setting?.severity
}

function applyOne(rule: IForbiddenRuleType, setting: RuleSetting): IForbiddenRuleType {
  const level = levelOf(setting)
  const adjusted =
    level === undefined ? rule : { ...rule, severity: level as Exclude<RuleLevel, 'off'> }
  if (typeof setting === 'string' || !setting.exclude) return adjusted
  const { from, to } = setting.exclude
  assertPatterns(rule.name!, 'from', from)
  assertPatterns(rule.name!, 'to', to)
  const result = { ...adjusted, from: withPathNot(adjusted.from as Restriction, from) }
  // 所有内置规则都有 to；IDependentsForbiddenRuleType 没有 to，用 module 表示，这里不处理
  return 'to' in adjusted
    ? ({ ...result, to: withPathNot(adjusted.to as Restriction, to) } as IForbiddenRuleType)
    : (result as IForbiddenRuleType)
}

/**
 * 按 `rules` 选项关闭规则、调整级别、追加例外。
 * 规则名写错时报错，免得以为关掉了其实没生效。`knownNames` 是写了不报错的全部规则名（默认是 `rules` 里的），
 * 包括要写选项才有的规则：没写选项时调整它不报错，也不生效
 */
export function applyRuleSettings(
  rules: IForbiddenRuleType[],
  settings: Readonly<Partial<Record<string, RuleSetting>>>,
  knownNames: Iterable<string | undefined> = rules.map((rule) => rule.name),
): IForbiddenRuleType[] {
  const names = new Set(knownNames)
  const unknown = Object.keys(settings).filter((name) => !names.has(name))
  if (unknown.length > 0) {
    throw new Error(
      `rules 里有不存在的规则：${unknown.join('、')}。可用的规则：${[...names].join('、')}`,
    )
  }
  const settingOf = (rule: IForbiddenRuleType) =>
    rule.name === undefined ? undefined : settings[rule.name]
  return rules
    .filter((rule) => levelOf(settingOf(rule)) !== 'off')
    .map((rule) => {
      const setting = settingOf(rule)
      return setting === undefined ? rule : applyOne(rule, setting)
    })
}
