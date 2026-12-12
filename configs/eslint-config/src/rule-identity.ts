/**
 * 一条 oxlint 规则在 ESLint 里叫哪几个名字：同名换算（前缀、扩展规则、react-hooks）和等价规则表，
 * 以及把 oxlint 诊断里的 code（`typescript(no-explicit-any)`）换回配置写法。
 *
 * 同名换算是测试用的**独立对照实现**：生产上在 ESLint 里关掉 oxlint 已经在跑的规则，靠的是 eslint-plugin-oxlint 自带的映射，
 * 这里故意不复用它，coverage.test.ts 才能发现插件映射或 oxlint 升级带来的偏差。
 * oxlint 新支持某个插件、规则名写法又和 ESLint 一侧不同时，coverage.test.ts 会失败，在这里补上换算。
 *
 * 等价规则表（ESLINT_REACT_EQUIVALENTS）是生产在用的：插件不知道这些规则重复，由 `equivalentRulesOff` 在 ESLint 里关掉。
 */

import type { ESLint } from 'eslint'

import { tseslint, pluginReactHooks } from './modules.ts'

/** oxlint 把 react-hooks 的规则放在 `react` 插件下（如 `react/rules-of-hooks`） */
const REACT_HOOKS_RULES = new Set(Object.keys(pluginReactHooks.rules))

/**
 * typescript-eslint 的扩展规则（与核心规则同名，如 `@typescript-eslint/no-unused-vars`）。
 * oxlint 的核心规则本身支持 TS 语法，一条 `no-unused-vars` 同时对应 ESLint 中的两个规则名。
 */
// tseslint.plugin 的类型声明里没有 rules 字段，运行时是有的
const TS_EXTENSION_RULES = new Set(Object.keys((tseslint.plugin as ESLint.Plugin).rules ?? {}))

/**
 * oxlint 的 react 规则 → @eslint-react 里查同一个问题的规则。两边名字和实现都不同，同名换算换算不出来，
 * eslint-plugin-oxlint 也不知道它们重复，所以在这里登记，oxlint 执行前者时由 `equivalentRulesOff` 在 ESLint 里关掉后者。
 *
 * 逐条在同一份代码上真实运行两个工具核对过：报的是同一处问题。级别以 oxlint 为准（correctness 都是 error）。
 * 差别只有一处：oxlint 的 `no-render-return-value` 只认 `ReactDOM.render(...)`，不认具名导入的 `render(...)`；
 * 后者仍然会被 @eslint-react 的 `dom-no-render`（React 19 删除了 render）报出来。
 *
 * 值是空数组：核对过，@eslint-react 没有对应的规则。oxlint 执行的每条 react 规则都要在这里登记，
 * 升级 oxlint 多出新规则时 coverage.test.ts 会列出来，核对后补上。
 */
const ESLINT_REACT_EQUIVALENTS: Readonly<Record<string, readonly string[]>> = {
  'react/forward-ref-uses-ref': [],
  'react/jsx-key': ['@eslint-react/no-missing-key'],
  'react/jsx-no-duplicate-props': [],
  'react/jsx-no-undef': [],
  'react/jsx-props-no-spread-multi': [],
  'react/no-children-prop': ['@eslint-react/jsx-no-children-prop'],
  'react/no-danger-with-children': ['@eslint-react/dom-no-dangerously-set-innerhtml-with-children'],
  'react/no-did-mount-set-state': ['@eslint-react/no-set-state-in-component-did-mount'],
  'react/no-did-update-set-state': ['@eslint-react/no-set-state-in-component-did-update'],
  'react/no-direct-mutation-state': ['@eslint-react/no-direct-mutation-state'],
  'react/no-find-dom-node': ['@eslint-react/dom-no-find-dom-node'],
  'react/no-is-mounted': [],
  'react/no-render-return-value': ['@eslint-react/dom-no-render-return-value'],
  'react/no-string-refs': [],
  'react/no-this-in-sfc': [],
  // 只查 UNSAFE_ 开头的生命周期（没开 checkAliases），对应 @eslint-react 的三条 no-unsafe-*
  'react/no-unsafe': [
    '@eslint-react/no-unsafe-component-will-mount',
    '@eslint-react/no-unsafe-component-will-receive-props',
    '@eslint-react/no-unsafe-component-will-update',
  ],
  'react/no-will-update-set-state': ['@eslint-react/no-set-state-in-component-will-update'],
  'react/void-dom-elements-no-children': ['@eslint-react/dom-no-void-elements-with-children'],
}

/** 一条 oxlint 规则在 ESLint 一侧的身份 */
interface RuleIdentity {
  /**
   * 同名换算得到的 ESLint 规则名（可能不止一个）：
   * - `typescript/no-explicit-any` → `@typescript-eslint/no-explicit-any`
   * - `react/rules-of-hooks`       → `react-hooks/rules-of-hooks`
   * - `no-unused-vars`             → `no-unused-vars` + `@typescript-eslint/no-unused-vars`
   */
  eslintNames: string[]
  /**
   * 其他插件里查同一个问题、名字不同的等价规则，oxlint 执行这条规则时 ESLint 关掉它们。
   * `undefined`：还没在等价规则表里核对过；空数组：核对过，没有对应的规则。
   */
  equivalents: readonly string[] | undefined
}

/**
 * oxlint 规则名（oxlintrc.json 里的写法：核心规则不带前缀，其余是 `插件/规则`）在 ESLint 一侧的身份
 */
export function ruleIdentity(oxlintName: string): RuleIdentity {
  return {
    eslintNames: eslintNamesOf(oxlintName),
    equivalents: Object.hasOwn(ESLINT_REACT_EQUIVALENTS, oxlintName)
      ? ESLINT_REACT_EQUIVALENTS[oxlintName]
      : undefined,
  }
}

function eslintNamesOf(name: string): string[] {
  const index = name.indexOf('/')
  const prefix = index === -1 ? 'eslint' : name.slice(0, index)
  const rule = index === -1 ? name : name.slice(index + 1)

  if (prefix === 'eslint') {
    return TS_EXTENSION_RULES.has(rule) ? [rule, `@typescript-eslint/${rule}`] : [rule]
  }
  if (prefix === 'typescript') return [`@typescript-eslint/${rule}`]
  if (prefix === 'react' && REACT_HOOKS_RULES.has(rule)) return [`react-hooks/${rule}`]
  return [name]
}

/**
 * oxlint 诊断里的 code → 规则在 oxlintrc.json 里的写法：
 * - `typescript(no-explicit-any)`  → `typescript/no-explicit-any`
 * - `eslint-plugin-react(jsx-key)` → `react/jsx-key`
 * - `eslint(no-debugger)`          → `no-debugger`
 *
 * 认不出的写法原样返回（测试里会显示成一条对不上的规则名，而不是抛错中断）。
 */
export function oxlintNameFromCode(code: string): string {
  const match = /^(?<plugin>[\w-]+)\((?<rule>[\w-]+)\)$/.exec(code)
  if (!match?.groups) return code
  const plugin = match.groups.plugin!.replace(/^eslint-plugin-/, '')
  const rule = match.groups.rule!
  return plugin === 'eslint' ? rule : `${plugin}/${rule}`
}
