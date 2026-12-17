import { it, expect } from 'vitest'

import { chooseSource, DEFAULT_SOURCE } from '../src/source.ts'

const places = { cwd: '/cwd', root: '/root' }
const configured = { source: 'git@config', ref: 'v1' }
const recorded = () => ({ source: 'git@recorded', ref: 'v2' })

it.each([
  [
    '命令行写了地址：只用命令行上的 ref',
    { source: 'git@cli' },
    { configured, recorded },
    { source: 'git@cli', ref: undefined, base: '/cwd' },
  ],
  [
    '命令行只写了 ref：配给配置里的地址',
    { ref: 'next' },
    { configured, recorded },
    { source: 'git@config', ref: 'next', base: '/root' },
  ],
  [
    '配置里的地址和 ref',
    {},
    { configured, recorded },
    { source: 'git@config', ref: 'v1', base: '/root' },
  ],
  [
    '配置里没有地址：用记下的，配置里的 ref 不配它',
    {},
    { configured: { ref: 'v1' }, recorded },
    { source: 'git@recorded', ref: 'v2', base: '/root' },
  ],
  [
    '都没有地址：默认仓库，配置里只写的 ref 配它',
    {},
    { configured: { ref: 'v1' } },
    { source: DEFAULT_SOURCE, ref: 'v1', base: '/root' },
  ],
] as const)('%s', (_, given, sources, chosen) => {
  expect(chooseSource(given, { ...sources, ...places })).toEqual(chosen)
})

it('前面有地址时不读记下的来源', () => {
  const read = (): never => {
    throw new Error('不该读')
  }
  expect(chooseSource({}, { configured, recorded: read, ...places }).source).toBe('git@config')
})
