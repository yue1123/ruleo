/** 页面内锚点：规则行为 `#rule-<规则名>`；旧的正反例链接 `#<例子 id>` 会定位到对应规则 */

const RULE_PREFIX = 'rule-'

/** 直接使用规则名（HTML id 允许 / 和 @），不同规则不会撞名 */
export function ruleAnchor(rule: string): string {
  return `${RULE_PREFIX}${rule}`
}

/** 从 location.hash 中解析出锚点（去掉 #，并解码）；编码不合法（如手写的 `#%E0`）时原样返回，不让页面报错 */
export function readHash(): string {
  const hash = location.hash.slice(1)
  try {
    return decodeURIComponent(hash)
  } catch {
    return hash
  }
}

export function isRuleAnchor(anchor: string): boolean {
  return anchor.startsWith(RULE_PREFIX)
}
