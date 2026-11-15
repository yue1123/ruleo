import type { IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleContext, FrameworkPreset } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/** 按源码目录和分层定义，生成规则里用到的路径正则 */
export function ruleContext(preset: FrameworkPreset, sourceDirectory: string): RuleContext {
  const root = escapeRegExp(sourceDirectory.replace(/^\.\//, '').replace(/\/$/, ''))
  return {
    root,
    layers(names) {
      const directories = names.flatMap((name) => {
        const layer = preset.layers.find((candidate) => candidate.name === name)
        if (!layer) throw new Error(`规则引用了不存在的层：${name}`)
        return layer.directories.map((directory) => escapeRegExp(directory))
      })
      return `^${root}/(${directories.join('|')})/`
    },
  }
}

/** 把分层定义转成 dependency-cruiser 的 forbidden 规则，规则名为 `<from>-not-to-<to...>` */
export function layerRules(preset: FrameworkPreset, context: RuleContext): IForbiddenRuleType[] {
  return preset.rules.map((rule) => ({
    name: `${rule.from}-not-to-${rule.to.join('-')}`,
    severity: 'error',
    comment: rule.comment,
    from: { path: context.layers([rule.from]) },
    to: { path: context.layers(rule.to) },
  }))
}
