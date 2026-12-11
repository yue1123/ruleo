import type { IForbiddenRuleType } from 'dependency-cruiser'

/** 有名字的规则：名字用于 `rules` 选项按名关闭或调整级别 */
export type NamedRule = IForbiddenRuleType & { name: string }

/**
 * 原样返回规则，只为保留每条规则名的字面量类型（`const` 类型参数），
 * 让 `rules` 选项的规则名有自动补全、写错时报类型错误
 */
export function defineRules<const T extends NamedRule[]>(rules: T): T {
  return rules
}
