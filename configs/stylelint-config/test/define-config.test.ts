/**
 * defineConfig 的选项：与 stylelint 原生字段含义一致。
 */

import path from 'node:path'
import { it, expect } from 'vitest'

import { defineConfig } from '../src/index.ts'
import { lint, ownConfigs, resolvedRules } from './helpers.ts'

const CODE = '.a {\n  color: red;\n  display: block;\n}\n'

it('extends 可以传配置对象，排在内置配置之后', async () => {
  // eslint-disable-next-line unicorn/no-null -- stylelint 用 null 关闭规则
  const config = defineConfig({ extends: [{ rules: { 'order/properties-order': null } }] })
  const [builtIn, extended] = await Promise.all([
    lint(CODE, 'src/a.css'),
    lint(CODE, 'src/a.css', { config }),
  ])
  expect(builtIn.warnings).toEqual(['3 order/properties-order'])
  expect(extended.warnings).toEqual([])
})

it('顶层 rules 里的 scss/ 规则：.css 不报 Unknown rule，.scss 照常生效', async () => {
  const config = defineConfig({ rules: { 'scss/dollar-variable-pattern': '^[a-z]' } })
  const [css, scss] = await Promise.all([
    lint('.a {\n  color: red;\n}\n', 'src/a.css', { config }),
    lint('$Foo: 1px;\n', 'src/a.scss', { config }),
  ])
  expect(css.warnings).toEqual([])
  expect(scss.warnings).toEqual(['1 scss/dollar-variable-pattern'])
})

it('默认配置下 .css 不开启任何 scss/ 规则', async () => {
  const rules = await resolvedRules('src/a.css')
  const enabled = Object.entries(rules).filter(
    ([rule, setting]) => rule.startsWith('scss/') && setting !== null,
  )
  expect(enabled).toEqual([])
})

it('预设、插件、语法都写成绝对路径：使用方用 pnpm 时写包名找不到', () => {
  const names = ownConfigs(defineConfig())
    .flatMap((config) => [config.extends, config.plugins, config.customSyntax].flat())
    .filter((entry) => typeof entry === 'string')
  expect(
    names.filter((name) => !path.isAbsolute(name)),
    '这些预设 / 插件 / 语法写的是包名：在 src/modules.ts 里用 import.meta.resolve 解析成绝对路径，再引用那个常量',
  ).toEqual([])
})
