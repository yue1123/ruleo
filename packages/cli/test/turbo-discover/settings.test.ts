import { it, expect, describe } from 'vitest'

import { readSettings, DiscoverError } from '../../src/plugins/turbo-discover/settings.ts'

const read = (turboDiscover: unknown) => readSettings({ turboDiscover }, 'package.json')

describe('package.json 的 turboDiscover', () => {
  it('没写时为空', () => {
    expect(readSettings({}, 'package.json')).toEqual({ scripts: {}, tools: {} })
  })

  it('读出 scripts 和 tools', () => {
    expect(
      read({
        scripts: { gen: 'side-effect', export: { category: 'build', outputs: ['out/**'] } },
        tools: { 'my-lint': 'check', serve: 'persistent', release: 'ignore' },
      }),
    ).toEqual({
      scripts: { gen: 'side-effect', export: { category: 'build', outputs: ['out/**'] } },
      tools: { 'my-lint': 'check', serve: 'persistent', release: 'ignore' },
    })
  })

  it('值写成对象时可以带 reason，原样读出来', () => {
    const scripts = {
      gen: { category: 'side-effect', reason: '写入 src/generated/' },
      export: { category: 'build', outputs: ['out/**'], reason: '导出静态站点' },
      lint: { category: 'check' },
    }
    expect(read({ scripts })).toEqual({ scripts, tools: {} })
  })

  it.each([
    ['不是对象', 'check', '要写成对象'],
    ['多余的键', { script: {} }, '只能写 scripts 和 tools，去掉 script'],
    ['值写错', { scripts: { gen: 'cache' } }, 'turboDiscover.scripts.gen 的值 "cache" 不对'],
    [
      'build 写成字符串',
      { scripts: { gen: 'build' } },
      '写成 { "category": "build", "outputs": [...] }',
    ],
    [
      'build 没有 outputs',
      { scripts: { gen: { category: 'build', outputs: [] } } },
      'outputs 要写成非空的 glob 数组',
    ],
    ['tools 不是对象', { tools: ['x'] }, 'turboDiscover.tools 要写成对象'],
    [
      'reason 不是一句话',
      { scripts: { gen: { category: 'check', reason: ' ' } } },
      'turboDiscover.scripts.gen 的 reason 要写成一句话',
    ],
    [
      '对象里有多余的键',
      { scripts: { gen: { category: 'check', why: 'x' } } },
      '只能写 category、outputs 和 reason，去掉 why',
    ],
    [
      '不是 build 却写了 outputs',
      { scripts: { gen: { category: 'check', outputs: ['dist/**'] } } },
      '去掉 outputs',
    ],
    [
      '对象里的类别写错',
      { scripts: { gen: { category: 'cache' } } },
      'turboDiscover.scripts.gen 的值 {"category":"cache"} 不对',
    ],
  ])('%s时报错，第一行说明怎么改', (_, value, message) => {
    expect(() => read(value)).toThrow(DiscoverError)
    expect(() => read(value)).toThrow(message)
  })
})
