import type { IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleContext, FrameworkPreset } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/** 按源码目录和分层定义，生成规则里用到的路径正则 */
export function ruleContext(
  preset: FrameworkPreset,
  sourceDirectory: string,
  httpPackage?: string,
): RuleContext {
  const root = escapeRegExp(trimDirectory(sourceDirectory))
  return {
    root,
    httpPackage: httpPackage === undefined ? undefined : httpPackageContext(httpPackage),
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

/** `./src/` → `src` */
function trimDirectory(directory: string): string {
  return directory.replace(/^\.\//, '').replace(/\/+$/, '')
}

/** 校验 httpPackage 选项：要写目录，不是包名 */
function httpPackageContext(value: string): NonNullable<RuleContext['httpPackage']> {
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
  return { pattern: `^${escapeRegExp(directory)}/`, directory }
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
