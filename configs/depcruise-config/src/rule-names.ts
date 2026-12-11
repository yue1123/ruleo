/**
 * 从预设推导每个框架的规则名类型，给 `rules` 选项提供自动补全和拼写检查。
 * 只有类型，没有运行时代码；规则名的运行时取值见 index.ts 的 ruleNames()，两者由 test/rule-names.test.ts 保证一致。
 */

import type { Framework } from './types.ts'
import type { FRAMEWORKS } from './frameworks/index.ts'
import type { circularRules } from './rules/circular.ts'

/** `['views', 'router']` → `'views-router'`，与 rules/layers.ts 拼规则名的方式一致 */
type Join<T extends readonly string[]> = T extends readonly [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? Rest['length'] extends 0
    ? Head
    : `${Head}-${Join<Rest>}`
  : never

/** 分层规则名：`<from>-not-to-<to...>` */
type LayerRuleName<Preset> = Preset extends { rules: readonly (infer Rule)[] }
  ? Rule extends { from: infer From extends string; to: infer To extends readonly string[] }
    ? `${From}-not-to-${Join<To>}`
    : never
  : never

/** 预设里分层以外的规则名（extraRules 返回的规则） */
type ExtraRuleName<Preset> = Preset extends {
  extraRules: (...parameters: never[]) => readonly (infer Rule)[]
}
  ? Rule extends { name: infer Name extends string }
    ? Name
    : never
  : never

/** 某个框架预设里全部内置规则的名字 */
export type RuleName<F extends Framework = Framework> =
  | LayerRuleName<(typeof FRAMEWORKS)[F]>
  | (typeof circularRules)[number]['name']
  | ExtraRuleName<(typeof FRAMEWORKS)[F]>
