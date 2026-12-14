import type { IForbiddenRuleType } from 'dependency-cruiser'

import type { LayerRule, RuleContext, FrameworkPreset } from '../types.ts'

import { sourceRoot, escapeRegExp, trimDirectory } from '../patterns.ts'

/** 按源码目录和分层定义，生成规则里用到的路径正则 */
export function ruleContext(
  preset: FrameworkPreset,
  sourceDirectory: string,
  httpPackage?: string,
): RuleContext {
  const root = sourceRoot(sourceDirectory)
  return {
    root,
    httpPackage: httpPackage === undefined ? undefined : httpPackageDirectory(httpPackage),
    layers(names) {
      const directories = layerDirectories(preset, names).map((directory) =>
        escapeRegExp(directory),
      )
      return `^${root}/(${directories.join('|')})/`
    },
  }
}

/** 这几层的目录名（相对源码目录，有别名时不止一个），按 `names` 的顺序；层名写错时报错 */
export function layerDirectories(preset: FrameworkPreset, names: readonly string[]): string[] {
  return names.flatMap((name) => {
    const layer = preset.layers.find((candidate) => candidate.name === name)
    if (!layer) throw new Error(`规则引用了不存在的层：${name}`)
    return layer.directories
  })
}

/** 校验 httpPackage 选项：要写目录，不是包名 */
function httpPackageDirectory(value: string): string {
  const directory = trimDirectory(value)
  if (value.startsWith('@')) {
    throw new Error(
      `httpPackage 要写请求包的目录（如 'packages/http'），不是包名：${value}。目录相对运行 depcruise 的目录`,
    )
  }
  if (directory === '' || directory === '.' || /^(\/|[a-z]:)|\\/i.test(directory)) {
    throw new Error(
      `httpPackage 要写请求包的目录，相对运行 depcruise 的目录、用 / 分隔，如 'packages/http'：${value}`,
    )
  }
  return directory
}

/** 分层规则的名字：`<from>-not-to-<to...>`，和 rule-names.ts 里推导类型的方式一致 */
export function layerRuleName(rule: Pick<LayerRule, 'from' | 'to'>): string {
  return `${rule.from}-not-to-${rule.to.join('-')}`
}

/** 把分层定义转成 dependency-cruiser 的 forbidden 规则 */
export function layerRules(preset: FrameworkPreset, context: RuleContext): IForbiddenRuleType[] {
  return preset.rules.map((rule) => ({
    name: layerRuleName(rule),
    severity: 'error',
    comment: rule.comment,
    from: { path: context.layers([rule.from]) },
    to: { path: context.layers(rule.to) },
  }))
}
