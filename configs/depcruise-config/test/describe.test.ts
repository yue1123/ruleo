/**
 * describeConfig：把 defineConfig 生成的配置讲成数据（预设、源码目录、分层表、目录约定）。
 *
 * 期望的分层表在这里独立写一遍，和 layers.test.ts 的 EXPECTATIONS、文档的分层表一致：
 * layers.test.ts 守着规则真的按这张表拦，这里守着讲出来的也是这张表。
 */

import { it, expect, describe } from 'vitest'

import type { Framework } from '../src/index.ts'

import { ruleNames, defineConfig, describeConfig } from '../src/index.ts'

/** 层（从上到下）→ 目录、可以引用的其他层 */
const TABLES: Record<Framework, [name: string, directories: string[], canImport: string[]][]> = {
  vue: [
    [
      'router',
      ['router'],
      ['views', 'components', 'composables', 'stores', 'api', 'types', 'utils'],
    ],
    ['views', ['views', 'pages'], ['components', 'composables', 'stores', 'api', 'types', 'utils']],
    ['components', ['components'], ['composables', 'stores', 'types', 'utils']],
    ['composables', ['composables', 'hooks'], ['stores', 'api', 'types', 'utils']],
    ['stores', ['stores'], ['api', 'types', 'utils']],
    ['api', ['api'], ['types', 'utils']],
    ['types', ['types'], []],
    ['utils', ['utils'], ['types']],
  ],
  react: [
    ['router', ['router'], ['pages', 'components', 'hooks', 'api', 'stores', 'types', 'utils']],
    ['pages', ['pages'], ['components', 'hooks', 'api', 'stores', 'types', 'utils']],
    ['components', ['components'], ['hooks', 'stores', 'types', 'utils']],
    ['hooks', ['hooks'], ['api', 'stores', 'types', 'utils']],
    ['api', ['api', 'services'], ['types', 'utils']],
    ['stores', ['stores', 'store'], ['types', 'utils']],
    ['types', ['types'], []],
    ['utils', ['utils', 'lib'], ['types']],
  ],
}

function describeOrThrow(...parameters: Parameters<typeof defineConfig>) {
  const description = describeConfig(defineConfig(...parameters))
  if (description === undefined) throw new Error('describeConfig 没有认出 defineConfig 的返回值')
  return description
}

describe.each(['vue', 'react'] as const)('describeConfig：%s 预设', (framework) => {
  it('给出预设、源码目录，以及每一层的目录和可以引用的层', () => {
    const { layers, ...rest } = describeOrThrow({ framework })
    expect(rest).toMatchObject({ framework, sourceDirectory: 'src' })
    expect(
      layers.map((layer) => [
        layer.name,
        layer.directories.map((directory) => directory.replace(/^src\//, '')),
        layer.canImport,
      ]),
      'describeConfig 讲出来的分层表和 TABLES 不一致。有意改了分层：同步改这里的 TABLES、layers.test.ts 的 EXPECTATIONS 和 docs/reference/depcheck/ 预设页的分层表；没想改分层：src/frameworks/ 里的 layers / rules 写错了',
    ).toEqual(TABLES[framework])
    for (const layer of layers) {
      expect(layer.directories.every((directory) => directory.startsWith('src/'))).toBe(true)
      expect(layer.description).not.toBe('')
      expect(layer).not.toHaveProperty('customized')
    }
  })

  it('约定里写的规则名都是这个预设的规则，默认配置下没有 httpPackage 才有的那条', () => {
    const names = new Set<string>(ruleNames(framework))
    const { conventions } = describeOrThrow({ framework })
    expect(conventions.length).toBeGreaterThan(0)
    for (const convention of conventions) {
      expect(convention.paths.length).toBeGreaterThan(0)
      expect(convention.description).not.toBe('')
      expect(
        convention.rules.filter((name) => !names.has(name)),
        '约定的 rules 里写了这个预设没有的规则名：改成检查这条约定的规则（预设文件的 conventions，或 src/conventions.ts）',
      ).toEqual([])
    }
    expect(conventions.flatMap((convention) => convention.rules)).not.toContain(
      'http-package-only-in-api',
    )
  })

  it('写了 httpPackage：请求库的约定换成请求包的目录', () => {
    const { conventions } = describeOrThrow({ framework, httpPackage: './packages/http/' })
    expect(
      conventions.find((convention) => convention.rules.includes('http-package-only-in-api')),
    ).toMatchObject({
      paths: ['packages/http/'],
      rules: ['http-client-only-in-api', 'http-package-only-in-api'],
    })
  })
})

describe('describeConfig：按生效的配置给', () => {
  it('sourceDirectory 改了，层的目录和约定里的路径跟着变', () => {
    const { sourceDirectory, layers, conventions } = describeOrThrow({
      framework: 'vue',
      sourceDirectory: './app/',
    })
    expect(sourceDirectory).toBe('app')
    expect(layers.find((layer) => layer.name === 'views')?.directories).toEqual([
      'app/views',
      'app/pages',
    ])
    expect(conventions.map((convention) => convention.paths)).toEqual([
      // 入口文件几种扩展名都算，和规则里的正则对应
      ['app/main.{ts,tsx,js,jsx}'],
      ['app/mocks/'],
      ['*.test.*', '*.spec.*', '__tests__/', 'app/testing/'],
      ['app/views/**/*.vue', 'app/pages/**/*.vue'],
      ['app/views/<名字>/components/', 'app/pages/<名字>/components/'],
      ['app/composables/', 'app/hooks/', 'app/stores/', 'app/api/', 'app/types/', 'app/utils/'],
      ['app/composables/', 'app/hooks/'],
      ['app/api/', 'app/utils/http'],
    ])
  })

  it('rules 里关掉一条分层规则：这一层可以引用的层里多出它禁止的那些', () => {
    const { layers } = describeOrThrow({
      framework: 'vue',
      rules: { 'components-not-to-api': 'off' },
    })
    expect(layers.find((layer) => layer.name === 'components')?.canImport).toEqual([
      'composables',
      'stores',
      'api',
      'types',
      'utils',
    ])
  })

  it('只改级别不算关掉', () => {
    const { layers } = describeOrThrow({
      framework: 'vue',
      rules: { 'components-not-to-api': 'warn' },
    })
    expect(layers.find((layer) => layer.name === 'components')?.canImport).not.toContain('api')
  })

  it('forbidden 整条替换了分层规则：标出是哪条，可以引用的层仍按原来的规则算', () => {
    const { layers } = describeOrThrow({
      framework: 'react',
      forbidden: [{ name: 'components-not-to-api', severity: 'error', from: {}, to: {} }],
    })
    const components = layers.find((layer) => layer.name === 'components')
    expect(components?.customized).toEqual(['components-not-to-api'])
    expect(components?.canImport).not.toContain('api')
    expect(layers.filter((layer) => layer.customized !== undefined)).toHaveLength(1)
  })

  it('rules 里给分层规则加了 exclude 例外：同样标出是哪条；只改级别的不标', () => {
    const { layers } = describeOrThrow({
      framework: 'vue',
      rules: {
        'components-not-to-api': { exclude: { from: ['^src/components/legacy/'] } },
        'views-not-to-router': { severity: 'warn' },
        // exclude 写了但是空的，等于没写
        'components-not-to-views-router': { exclude: { from: [] } },
      },
    })
    expect(layers.flatMap((layer) => layer.customized ?? [])).toEqual(['components-not-to-api'])
    expect(layers.find((layer) => layer.name === 'components')?.canImport).not.toContain('api')
  })

  it('forbidden 里另加的规则（名字不是预设里的）：列在 extraRules 里，关掉的不列，没写名字的也算', () => {
    const custom = {
      severity: 'error',
      from: { path: '^src/components' },
      to: { path: '^src/stores' },
    } as const
    const description = describeOrThrow({
      framework: 'vue',
      forbidden: [
        { name: 'components-not-to-stores', ...custom },
        { name: 'turned-off', ...custom },
        // 同名替换的是内置规则，不算另加
        { name: 'components-not-to-api', ...custom },
        custom,
      ],
      rules: { 'turned-off': 'off' },
    })
    expect(description.extraRules).toEqual(['components-not-to-stores', '（没写名字的规则）'])
    // 分层表不猜另加的规则限制了什么
    expect(description.layers.find((layer) => layer.name === 'components')?.canImport).toContain(
      'stores',
    )
    expect(describeOrThrow({ framework: 'vue' })).not.toHaveProperty('extraRules')
  })

  it('约定对应的规则都关掉了就不再给出，关了一部分的只留还生效的', () => {
    const { conventions } = describeOrThrow({
      framework: 'vue',
      rules: {
        'not-to-test': 'off',
        'not-to-mocks': 'off',
        'views-only-in-router': { severity: 'off' },
      },
    })
    const rules = conventions.map((convention) => convention.rules)
    expect(rules).not.toContainEqual(['not-to-test'])
    expect(rules).not.toContainEqual(['views-only-in-router'])
    expect(rules).toContainEqual(['msw-only-in-mocks', 'mocks-only-to-api-types-utils'])
  })

  it('不是 defineConfig 的返回值本身：返回 undefined', () => {
    const config = defineConfig({ framework: 'vue' })
    expect(describeConfig({ ...config })).toBeUndefined()
    expect(describeConfig({ forbidden: [] })).toBeUndefined()
  })
})
