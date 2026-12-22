/** 一起升会不会冲突 */

import { it, expect, describe } from 'vitest'

import type { Requirements } from '../../src/plugins/deps/manifest.ts'

import { findConflicts, findUnreadable } from '../../src/plugins/deps/conflicts.ts'

type Versions = Record<string, [version: string, peers?: Record<string, string>, node?: string]>

function versions(written: Versions): Map<string, Requirements> {
  return new Map(
    Object.entries(written).map(([name, [version, peers = {}, node]]) => [
      name,
      { version, peers, ...(node !== undefined && { node }) },
    ]),
  )
}

/** `targets` 不写时全部一起升 */
function conflictsOf(
  installed: Versions,
  latest: Versions,
  options: { targets?: string[]; node?: string } = {},
): Record<string, string> {
  const { node, targets = Object.keys(latest) } = options
  const scopes = [versions(installed)]
  const found = findConflicts(
    { scopes, ...(node !== undefined && { node }) },
    versions(latest),
    new Set(targets),
  )
  return Object.fromEntries(found)
}

describe('peerDependencies', () => {
  it('别的包不允许新版本：不能升', () => {
    expect(
      conflictsOf(
        { typescript: ['6.0.3'], tslint: ['8.0.0', { typescript: '<6.1.0' }] },
        { typescript: ['7.0.0'] },
      ),
    ).toEqual({ typescript: 'tslint 8.0.0 要求 typescript <6.1.0' })
  })

  it('那个包的新版本允许了：两个一起升没有冲突，只升一个有', () => {
    const installed: Versions = { vue: ['2.7.0'], router: ['3.0.0', { vue: '^2.0.0' }] }
    const latest: Versions = { vue: ['3.5.0'], router: ['4.0.0', { vue: '^3.0.0' }] }
    expect(conflictsOf(installed, latest)).toEqual({})
    expect(conflictsOf(installed, latest, { targets: ['router'] })).toEqual({
      router: 'router 4.0.0 要求 vue ^3.0.0，要和 vue 一起升',
    })
    expect(conflictsOf(installed, latest, { targets: ['vue'] })).toEqual({
      vue: 'router 3.0.0 要求 vue ^2.0.0',
    })
  })

  it('一个升不了，要求它升的也跟着升不了', () => {
    expect(
      conflictsOf(
        {
          typescript: ['6.0.0'],
          lint: ['1.0.0', { typescript: '<7' }],
          tool: ['1.0.0', { typescript: '*' }],
        },
        { typescript: ['7.0.0'], tool: ['2.0.0', { typescript: '>=7' }] },
      ),
    ).toEqual({
      typescript: 'lint 1.0.0 要求 typescript <7',
      tool: 'tool 2.0.0 要求 typescript >=7，现在是 6.0.0',
    })
  })

  it('现在就对不上的不算：不是这次升级带来的', () => {
    expect(
      conflictsOf({ vue: ['3.0.0'], old: ['1.0.0', { vue: '^2.0.0' }] }, { vue: ['3.5.0'] }),
    ).toEqual({})
  })
})

describe('Node 版本', () => {
  const node = '^22.0.0 || >=24'

  it('新版本不支持项目写的 Node：不能升', () => {
    expect(conflictsOf({ a: ['1.0.0'] }, { a: ['2.0.0', {}, '>=24'] }, { node })).toEqual({
      a: `a 2.0.0 要求 Node >=24，项目支持的是 ${node}`,
    })
    expect(conflictsOf({ a: ['1.0.0'] }, { a: ['2.0.0', {}, '>=20'] }, { node })).toEqual({})
  })

  it('项目没写、现在装的就不满足：不拦', () => {
    expect(conflictsOf({ a: ['1.0.0'] }, { a: ['2.0.0', {}, '>=24'] })).toEqual({})
    expect(
      conflictsOf({ a: ['1.0.0', {}, '>=24'] }, { a: ['1.1.0', {}, '>=24'] }, { node }),
    ).toEqual({})
  })
})

describe('写法看不懂的要求：放行，但要说出来', () => {
  const installed: Versions = {
    vue: ['3.0.0'],
    plugin: ['1.0.0', { vue: '^2 | ^3' }],
    local: ['1.0.0', { vue: 'catalog:' }],
    fine: ['1.0.0', { vue: '>= 2 < 5' }],
  }
  const unreadableOf = (latest: Versions, raised: string[], node?: string): string[] =>
    findUnreadable(
      { scopes: [versions(installed)], ...(node !== undefined && { node }) },
      versions(latest),
      new Set(raised),
    )

  it('升的是它要求的包、或它自己：都提醒，不拦', () => {
    expect(conflictsOf(installed, { vue: ['4.0.0'] })).toEqual({})
    expect(unreadableOf({ vue: ['4.0.0'] }, ['vue'])).toEqual([
      'plugin 1.0.0 对 vue 的要求写成了 "^2 | ^3"',
    ])
    expect(unreadableOf({ plugin: ['2.0.0', { vue: 'latest' }] }, ['plugin'])).toEqual([
      'plugin 2.0.0 对 vue 的要求写成了 "latest"',
    ])
  })

  it('两边都不升、新版本已经写对了：不提', () => {
    expect(unreadableOf({ fine: ['2.0.0'] }, ['fine'])).toEqual([])
    expect(unreadableOf({ plugin: ['2.0.0', { vue: '^3.0.0' }] }, ['plugin'])).toEqual([])
  })

  it('Node 的要求看不懂也提醒；项目没写 engines.node 时本来就不查', () => {
    const latest: Versions = { vue: ['4.0.0', {}, 'node 24'], plugin: ['2.0.0'] }
    const message = 'vue 4.0.0 对 Node 的要求写成了 "node 24"'
    expect(unreadableOf(latest, ['vue', 'plugin'], '>=22')).toEqual([message])
    expect(unreadableOf(latest, ['vue', 'plugin'])).toEqual([])
  })
})
