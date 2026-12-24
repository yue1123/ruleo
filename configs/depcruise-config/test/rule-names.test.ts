/**
 * 规则名的类型（src/rule-names.ts 从预设推导）要和运行时的 ruleNames() 一致，并且能拦下写错的规则名。
 *
 * 期望的规则名在这里独立写一遍：类型和运行时都和它比，任何一边推导错了都会失败。
 * 类型断言（expectTypeOf、@ts-expect-error）由 typecheck（tsc）检查，运行时断言由 vitest 检查。
 */

import { it, expect, describe, expectTypeOf } from 'vitest'

import type { RuleName } from '../src/index.ts'

import { ruleNames, defineConfig } from '../src/index.ts'

const VUE = [
  'views-not-to-router',
  'components-not-to-views-router',
  'components-not-to-api',
  'composables-not-to-views-router-components',
  'stores-not-to-views-router-components-composables',
  'api-not-to-views-router-components-composables-stores',
  'utils-not-to-views-router-components-composables-stores-api',
  'types-not-to-views-router-components-composables-stores-api-utils',
  'no-circular',
  'no-non-package-json',
  'not-to-unresolvable',
  'not-to-dev-dep',
  'not-to-test',
  'no-unused-files',
  'not-to-mocks',
  'mocks-only-dynamic-in-entry',
  'msw-only-in-mocks',
  'mocks-only-to-api-types-utils',
  'views-only-in-router',
  'views-not-to-other-views',
  'logic-not-to-vue',
  'no-vue-in-logic-layers',
  'http-client-only-in-api',
  'http-package-only-in-api',
  'query-only-in-composables',
] as const

const REACT = [
  'pages-not-to-router',
  'components-not-to-pages-router',
  'components-not-to-api',
  'hooks-not-to-pages-router-components',
  'api-not-to-pages-router-components-hooks-stores',
  'stores-not-to-pages-router-components-hooks-api',
  'utils-not-to-pages-router-components-hooks-api-stores',
  'types-not-to-pages-router-components-hooks-api-stores-utils',
  'no-circular',
  'no-non-package-json',
  'not-to-unresolvable',
  'not-to-dev-dep',
  'not-to-test',
  'no-unused-files',
  'not-to-mocks',
  'mocks-only-dynamic-in-entry',
  'msw-only-in-mocks',
  'mocks-only-to-api-types-utils',
  'pages-not-to-other-pages',
  'logic-not-to-jsx',
  'no-jsx-in-logic-layers',
  'http-client-only-in-api',
  'http-package-only-in-api',
  'query-only-in-hooks',
] as const

/** 运行时的规则名和清单对不上时怎么办 */
const HOW_TO_FIX =
  'ruleNames() 和清单不一致。加了、删了、改名了规则：同步改这个文件里的清单和 docs/reference/depcheck/ 的文档；要写选项才有的规则：让 src/index.ts 的 ruleNames() 打开那个选项，名字照样列出来'

// 下面两处 expectTypeOf 在 typecheck 时报错（类型不相等）：清单没同步；
// 或者规则名的类型退化成了 string，因为新规则没用 src/rules/define.ts 的 defineRules 定义、预设没写 as const satisfies FrameworkPreset
describe('规则名', () => {
  it('Vue：类型和运行时都与期望一致', () => {
    expectTypeOf<RuleName<'vue'>>().toEqualTypeOf<(typeof VUE)[number]>()
    expect(ruleNames('vue'), HOW_TO_FIX).toEqual(VUE)
  })

  it('React：类型和运行时都与期望一致', () => {
    expectTypeOf<RuleName<'react'>>().toEqualTypeOf<(typeof REACT)[number]>()
    expect(ruleNames('react'), HOW_TO_FIX).toEqual(REACT)
  })
})

describe('rules 选项的类型检查', () => {
  it('内置规则名和 forbidden 里追加的规则名都可以写', () => {
    const config = defineConfig({
      framework: 'vue',
      forbidden: [{ name: 'no-lodash', severity: 'error', from: {}, to: { path: '^lodash' } }],
      rules: { 'views-not-to-other-views': 'off', 'no-lodash': 'warn' },
    })
    expect(config.forbidden!.map((rule) => rule.name)).not.toContain('views-not-to-other-views')
  })

  it('写错时在类型检查阶段就报错', () => {
    expect(() =>
      // @ts-expect-error 规则名拼错
      defineConfig({ framework: 'vue', rules: { 'views-not-to-other-view': 'off' } }),
    ).toThrow('不存在的规则')
    expect(() =>
      // @ts-expect-error React 预设的规则名不能用在 Vue 预设上
      defineConfig({ framework: 'vue', rules: { 'pages-not-to-router': 'off' } }),
    ).toThrow('不存在的规则')
    // @ts-expect-error 级别只能是 off / info / warn / error
    expect(defineConfig({ framework: 'vue', rules: { 'no-circular': 'warning' } })).toBeDefined()
  })
})
