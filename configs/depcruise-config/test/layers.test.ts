/**
 * 分层矩阵：为每一对目录（含 Vue 的目录别名）各写一个引用，检查报出的违规恰好是分层表禁止的那些。
 *
 * 期望的依赖表在这里独立写一遍（与文档的分层表一致），不从 src 推导，否则测不出规则写错。
 */

import { it, expect, describe } from 'vitest'

import type { Framework } from '../src/index.ts'

import { MODULE, cruise, importValue, vueComponent } from './helpers.ts'

interface Expectation {
  /** 层 → 属于它的目录 */
  directories: Record<string, string[]>
  /** 层 → 可以引用的其他层（同层之间总是允许） */
  allowed: Record<string, string[]>
  /** UI 层的文件写成组件：Vue 写成 .vue 单文件组件，React 写成 .tsx */
  uiFiles: { layers: string[]; extension: 'vue' | 'tsx' }
  /** 这些层里不同的模块之间也不能互相引用（页面之间） */
  isolatedLayers: string[]
}

const EXPECTATIONS: Record<Framework, Expectation> = {
  vue: {
    directories: {
      router: ['router'],
      views: ['views', 'pages'],
      components: ['components'],
      composables: ['composables', 'hooks'],
      stores: ['stores'],
      api: ['api'],
      types: ['types'],
      utils: ['utils'],
    },
    allowed: {
      router: ['views', 'components', 'composables', 'stores', 'api', 'types', 'utils'],
      views: ['components', 'composables', 'stores', 'api', 'types', 'utils'],
      components: ['composables', 'stores', 'types', 'utils'],
      composables: ['stores', 'api', 'types', 'utils'],
      stores: ['api', 'types', 'utils'],
      api: ['types', 'utils'],
      utils: ['types'],
      types: [],
    },
    uiFiles: { layers: ['views', 'components'], extension: 'vue' },
    isolatedLayers: ['views'],
  },
  react: {
    directories: {
      router: ['router'],
      pages: ['pages'],
      components: ['components'],
      hooks: ['hooks'],
      api: ['api', 'services'],
      stores: ['stores', 'store'],
      types: ['types'],
      utils: ['utils', 'lib'],
    },
    allowed: {
      router: ['pages', 'components', 'hooks', 'api', 'stores', 'types', 'utils'],
      pages: ['components', 'hooks', 'api', 'stores', 'types', 'utils'],
      components: ['hooks', 'stores', 'types', 'utils'],
      hooks: ['api', 'stores', 'types', 'utils'],
      api: ['types', 'utils'],
      stores: ['types', 'utils'],
      utils: ['types'],
      types: [],
    },
    uiFiles: { layers: ['pages', 'components'], extension: 'tsx' },
    isolatedLayers: ['pages'],
  },
}

/** 每个目录一个没有依赖的 index.ts，加上每一对目录之间的引用（相对路径和 @/ 别名交替） */
function matrix({ directories, allowed, uiFiles, isolatedLayers }: Expectation, root: string) {
  const entries = Object.entries(directories).flatMap(([layer, names]) =>
    names.map((name) => ({ layer, name })),
  )
  const files: Record<string, string> = {}
  const forbidden: string[] = []
  for (const { name } of entries) files[`${root}/${name}/index.ts`] = MODULE
  let count = 0
  for (const from of entries) {
    for (const to of entries) {
      if (from.name === to.name) continue
      const specifier = count++ % 2 === 0 ? `../${to.name}/index` : `@/${to.name}/index`
      const isUi = uiFiles.layers.includes(from.layer)
      const file = `${root}/${from.name}/to-${to.name}.${isUi ? uiFiles.extension : 'ts'}`
      files[file] =
        isUi && uiFiles.extension === 'vue'
          ? vueComponent(`import { value } from '${specifier}'\nconst copy = value\n`)
          : importValue(specifier)
      const isForbidden =
        from.layer === to.layer
          ? isolatedLayers.includes(from.layer)
          : !allowed[from.layer]!.includes(to.layer)
      if (isForbidden) {
        forbidden.push(`${file} -> ${root}/${to.name}/index.ts`)
      }
    }
  }
  return { files, forbidden: forbidden.toSorted((a, b) => a.localeCompare(b)) }
}

/**
 * 矩阵只测分层：Vue 预设把 views/ 下的 .vue 当成入口，没有 main.ts 时其他文件都会被 no-unused-files 报出来
 */
const ONLY_LAYERS = { rules: { 'no-unused-files': 'off' } } as const

/** 分层矩阵对不上时怎么办：期望表是独立手写的，不会跟着预设变 */
const HOW_TO_FIX =
  '报出的违规和 EXPECTATIONS 不一致。有意改了分层：同步改这里的 EXPECTATIONS、describe.test.ts 的 TABLES 和 docs/reference/depcheck/ 预设页的分层表；没想改分层：src/frameworks/ 里的 layers / rules 写错了'

/** 去掉规则名，只比较 from -> to */
const withoutRule = (violation: string): string => violation.replace(/ \(.*\)$/, '')

describe.each(Object.keys(EXPECTATIONS) as Framework[])('%s 分层', (framework) => {
  const expectation = EXPECTATIONS[framework]

  it('只拦下分层表禁止的引用', () => {
    const { files, forbidden } = matrix(expectation, 'src')
    const violations = cruise(files, { framework, ...ONLY_LAYERS })
    expect(
      violations.map((violation) => withoutRule(violation)),
      HOW_TO_FIX,
    ).toEqual(forbidden)
  })

  it('sourceDirectory 可以改成其他目录', () => {
    const { files, forbidden } = matrix(expectation, 'app')
    const violations = cruise(files, { framework, sourceDirectory: 'app', ...ONLY_LAYERS })
    expect(
      violations.map((violation) => withoutRule(violation)),
      HOW_TO_FIX,
    ).toEqual(forbidden)
  })
})
