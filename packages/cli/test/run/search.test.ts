/**
 * 搜索的排序。期望表在写打分函数之前手写（CASES），留出组在打分函数写完之后才写、之后没再调整（HOLDOUT），
 * 都从 ruleo run 的原型原样搬来。结果用「短名/脚本名」表示，根目录写成 root。
 */

import { it, expect, describe } from 'vitest'

import type { Ranked, ScriptEntry } from '../../src/plugins/run/search.ts'

import { ENTRIES } from './workspace-scripts.ts'
import { rank } from '../../src/plugins/run/search.ts'

function idOf({ package: { name, isRoot }, script }: ScriptEntry): string {
  return `${isRoot ? 'root' : name.replace(/^@[^/]+\//u, '')}/${script}`
}

function scriptOf(id: string): string {
  return id.slice(id.indexOf('/') + 1)
}

interface Case {
  query: string
  /** 第一个结果是其中之一，或满足条件 */
  top1?: string[] | ((id: string) => boolean)
  /** 前三个结果都满足条件 */
  top3?: (id: string) => boolean
}

const CASES: Case[] = [
  { query: 'vue dev', top1: ['playground-vue/dev'] },
  { query: 'react test', top1: ['playground-react/test'] },
  { query: 'eslint typegen', top1: ['eslint-config/typegen'] },
  { query: 'typegen', top1: ['eslint-config/typegen'] },
  { query: 'docs dev', top1: ['root/docs:dev', 'docs/docs:dev'] },
  { query: 'lintfix vue', top1: ['playground-vue/lint:fix'] },
  { query: 'vite test', top1: ['vite-config/test'] },
  { query: 'cli build', top1: ['cli/build'] },
  { query: 'frm tst', top1: ['frame/test'] },
  { query: 'lint', top3: (id) => scriptOf(id) === 'lint' },
  { query: 'insp all', top1: ['root/lint:inspect:all'] },
  { query: 'turbo check', top1: ['root/turbo:check'] },
  { query: 'stylelint', top1: (id) => id.startsWith('stylelint-config/') },
  { query: 'create prepack', top1: ['create/prepack'] },
  { query: 'vue lnt', top1: ['playground-vue/lint'] },
  { query: 'dev', top3: (id) => scriptOf(id) === 'dev' },
]

const HOLDOUT: Case[] = [
  { query: 'tw test', top1: ['tailwind-utilities/test'] },
  { query: 'lefthook', top1: (id) => id.startsWith('lefthook-config/') },
  { query: 'depcruise lint', top1: ['depcruise-config/lint'] },
  { query: 'react preview', top1: ['playground-react/preview'] },
  { query: 'fmt', top1: ['root/format'] },
  { query: 'verify', top1: ['root/verify'] },
  { query: 'docs build', top1: ['root/docs:build', 'docs/build'] },
  { query: 'typecheck cli', top1: ['cli/typecheck'] },
  { query: 'build', top3: (id) => scriptOf(id) === 'build' },
  { query: 'discover', top1: ['root/turbo:discover'] },
]

function ranked(query: string, currentPackage?: string): string[] {
  return rank(ENTRIES, query, currentPackage).map(({ entry }) => idOf(entry))
}

function check({ query, top1, top3 }: Case): void {
  const ids = ranked(query)
  const firstThree = ids.slice(0, 3)
  if (top1 !== undefined) {
    const [first = '（没有结果）'] = ids
    const isExpected = typeof top1 === 'function' ? top1(first) : top1.includes(first)
    expect(isExpected, `「${query}」排第一的是 ${first}，前三个：${firstThree.join('、')}`).toBe(
      true,
    )
  }
  if (top3 === undefined) return
  expect(firstThree).toHaveLength(3)
  expect(
    firstThree.every((id) => top3(id)),
    `「${query}」的前三个：${firstThree.join('、')}`,
  ).toBe(true)
}

describe('写打分函数之前定的期望', () => {
  it.each(CASES)('$query', (testCase) => {
    check(testCase)
  })
})

describe('留出组：打分函数写完之后才写', () => {
  it.each(HOLDOUT)('$query', (testCase) => {
    check(testCase)
  })
})

describe('顺序', () => {
  it('分数相同时，当前目录所在的包排前面', () => {
    expect(ranked('dev')[0]).toBe('root/dev')
    expect(ranked('dev', '@ruleo/playground-vue')[0]).toBe('playground-vue/dev')
  })

  it('查询为空时列出全部：当前包的脚本排最前，其余按原来的顺序', () => {
    const all = ENTRIES.map((entry) => idOf(entry))
    expect(ranked('')).toEqual(all)

    const ids = ranked('  ', '@ruleo/cli')
    const own = all.filter((id) => id.startsWith('cli/'))
    expect(own).toEqual(['cli/build', 'cli/prepack', 'cli/typecheck', 'cli/lint:fix', 'cli/test'])
    expect(ids).toEqual([...own, ...all.filter((id) => !id.startsWith('cli/'))])
  })

  it('每个词都要命中', () => {
    expect(rank(ENTRIES, 'vue zzz')).toEqual([])
  })

  it('不看命令原文：只在命令里出现的词搜不到', () => {
    // 根目录的 format 是 prettier --write .，包名和脚本名里都没有 prettier
    expect(rank(ENTRIES, 'prettier')).toEqual([])
  })
})

describe('高亮', () => {
  function highlighted(ranked: Ranked | undefined): { package: string; script: string } {
    const pick = (text: string, positions: ReadonlySet<number>): string =>
      [...text].filter((_, index) => positions.has(index)).join('')
    return {
      package: pick(ranked?.entry.package.name ?? '', ranked?.highlights.package ?? new Set()),
      script: pick(ranked?.entry.script ?? '', ranked?.highlights.script ?? new Set()),
    }
  }

  it.each([
    ['vue dev', { package: 'vue', script: 'dev' }],
    // 去掉 : 后相同：冒号不算匹配到的字符
    ['lintfix vue', { package: 'vue', script: 'lintfix' }],
    ['frm tst', { package: 'frm', script: 'tst' }],
    ['cli build', { package: 'cli', script: 'build' }],
  ])('%s', (query, expected) => {
    expect(highlighted(rank(ENTRIES, query)[0])).toEqual(expected)
  })
})

describe('只有 : 或 - 的词', () => {
  it('只留下脚本名里有这个字符的，不是全部都算命中', () => {
    const results = rank(ENTRIES, ':').map(({ entry }) => entry.script)
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((script) => script.includes(':'))).toBe(true)
  })
})

describe('说明', () => {
  const owner = (name: string) => ({ name, dir: name, path: `/r/${name}`, isRoot: false })
  const entries: ScriptEntry[] = [
    { package: owner('web'), script: 'dev', command: 'vite', description: '启动开发服务器' },
    { package: owner('web'), script: 'build', command: 'vite build', description: '打包到 dist' },
    { package: owner('preview'), script: 'serve', command: 'x', description: 'Build preview' },
  ]
  const ids = (query: string): string[] =>
    rank(entries, query).map(({ entry }) => `${entry.package.name}/${entry.script}`)

  it('能按说明里的字搜到，不分大小写', () => {
    expect(ids('启动')).toEqual(['web/dev'])
    expect(ids('dist')).toEqual(['web/build'])
  })

  it('命中名字的排在只命中说明的前面', () => {
    // preview/serve 的说明里有 build，web/build 的脚本名就是 build
    expect(ids('build')).toEqual(['web/build', 'preview/serve'])
  })

  it('转小写后变长的字符不让高亮错位：标在原文的位置上', () => {
    const special: ScriptEntry[] = [
      { package: owner('x'), script: 'deploy', command: 'd', description: 'İstanbul 部署' },
    ]
    expect([...(rank(special, '部署')[0]?.highlights.description ?? [])]).toEqual([9, 10])
    expect([...(rank(special, 'i̇s')[0]?.highlights.description ?? [])]).toEqual([0, 1])
  })

  it('命中的字在说明里标出来', () => {
    expect([...(rank(entries, '开发')[0]?.highlights.description ?? [])]).toEqual([2, 3])
  })
})
