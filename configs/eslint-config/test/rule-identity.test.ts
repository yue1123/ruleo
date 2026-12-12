/**
 * oxlint 规则名在 ESLint 一侧的身份：同名换算、等价规则，以及诊断 code 的解析。
 */

import { it, expect, describe } from 'vitest'

import { ruleIdentity, oxlintNameFromCode } from '../src/rule-identity.ts'

describe('ruleIdentity', () => {
  it.each([
    ['核心规则', 'no-debugger', ['no-debugger']],
    [
      '扩展规则对应两个名字',
      'no-unused-vars',
      ['no-unused-vars', '@typescript-eslint/no-unused-vars'],
    ],
    ['typescript/ 前缀', 'typescript/no-explicit-any', ['@typescript-eslint/no-explicit-any']],
    ['react-hooks 的规则', 'react/rules-of-hooks', ['react-hooks/rules-of-hooks']],
    ['其他插件原样返回', 'unicorn/no-thenable', ['unicorn/no-thenable']],
  ])('%s：%s', (_case, name, eslintNames) => {
    expect(ruleIdentity(name)).toEqual({ eslintNames, equivalents: undefined })
  })

  it.each([
    ['有等价规则', 'react/jsx-key', ['@eslint-react/no-missing-key']],
    ['核对过、没有等价规则', 'react/no-is-mounted', []],
    ['没登记', 'react/not-registered', undefined],
  ])('普通 react 规则，%s：%s', (_case, name, equivalents) => {
    expect(ruleIdentity(name)).toEqual({ eslintNames: [name], equivalents })
  })
})

describe('oxlintNameFromCode', () => {
  it.each([
    ['typescript(no-explicit-any)', 'typescript/no-explicit-any'],
    ['eslint-plugin-react(jsx-key)', 'react/jsx-key'],
    ['eslint(no-debugger)', 'no-debugger'],
    ['unicorn(no-thenable)', 'unicorn/no-thenable'],
  ])('%s → %s', (code, name) => {
    expect(oxlintNameFromCode(code)).toBe(name)
  })

  it.each(['no-debugger', 'typescript/no-explicit-any', 'eslint(no debugger)', ''])(
    '认不出的写法原样返回：%j',
    (code) => {
      expect(oxlintNameFromCode(code)).toBe(code)
    },
  )
})
