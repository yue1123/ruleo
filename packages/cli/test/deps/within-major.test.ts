/** 最新的是大版本时，现在的大版本里的新版本也要列出来、能升。pnpm 是假的（helpers.ts） */

import { it, expect, describe } from 'vitest'

import type { Registry } from './helpers.ts'

import { KEYS, inFakeTerminal } from '../terminal.ts'
import { read, dataOf, repository, dependenciesOf, runDependencies } from './helpers.ts'

type Versions = Record<string, Record<string, unknown>>

const DAY = 24 * 60 * 60 * 1000
const ago = (days: number): string => new Date(Date.now() - days * DAY).toISOString()

/** pinia 3.0.3 → 最新 4.1.1，3.x 里还有 3.0.4、3.1.0-beta.1 */
const PINIA: Versions = {
  '2.3.1': {},
  '3.0.3': {},
  '3.0.4': {},
  '3.1.0-beta.1': {},
  '4.0.0': {},
  '4.1.1': {},
}

/** 包 a 依赖 pinia，写的是 `range`，装的是 `installed` */
function create({
  range = '^3.0.3',
  installed = '3.0.3',
  ...registry
}: Partial<Registry> & { range?: string; installed?: string } = {}): string {
  return repository(
    { latest: { pinia: '4.1.1' }, versions: { pinia: PINIA }, ...registry },
    { 'packages/a/package.json': { name: 'a', dependencies: { pinia: range } } },
    { 'packages/a': { pinia: { version: installed } } },
  )
}

/** list 里每一条：升到哪个版本、状态、改成什么 */
async function listed(root: string): Promise<string[]> {
  const { exitCode, stdout } = await runDependencies(root, ['--json'])
  expect(exitCode, stdout).toBe(0)
  const { updates } = dataOf(stdout) as {
    updates: { name: string; latest: string; status: string; changes: { to: string }[] }[]
  }
  return updates.map(
    ({ name, status, changes }) => `${name} ${status} ${changes.map(({ to }) => to).join(' ')}`,
  )
}

describe('list', () => {
  it('两条都列：不跨大版本的和大版本的；预发布版本不算', async () => {
    const root = create()
    expect(await listed(root)).toEqual(['pinia compatible ^3.0.4', 'pinia major ^4.1.1'])
    const { stdout } = await runDependencies(root, [])
    expect(stdout).toContain('可以直接升 · 各个包（1）\n└── a\n    └── pinia  ^3.0.3  →  ^3.0.4\n')
    expect(stdout).toContain('└── pinia  ^3.0.3  →  ^4.1.1\n')
  })

  it.each([
    ['写死的版本：照样在大版本里找', '3.0.3', ['pinia compatible 3.0.4', 'pinia major 4.1.1']],
    ['~ 是特意只收修订号的', '~3.0.3', ['pinia compatible ~3.0.4', 'pinia major ~4.1.1']],
    ['现在的大版本里已经是最新的', '^3.0.4', ['pinia major ^4.1.1']],
  ])('%s', async (_, range, expected) => {
    expect(await listed(create({ range }))).toEqual(expected)
  })

  it('~ 不升到次版本', async () => {
    const versions = { pinia: { ...PINIA, '3.2.0': {} } }
    expect(await listed(create({ range: '~3.0.3', versions }))).toContain('pinia compatible ~3.0.4')
    expect(await listed(create({ versions }))).toContain('pinia compatible ^3.2.0')
  })

  it('范围写得低、装的已经是最新的：不列', async () => {
    expect(await listed(create({ installed: '3.0.4' }))).toEqual(['pinia major ^4.1.1'])
  })

  it('最新的不跨大版本：不多查一遍', async () => {
    const root = create({ latest: { pinia: '3.0.4' } })
    expect(await listed(root)).toEqual(['pinia compatible ^3.0.4'])
    expect(read(root, 'calls.log')).not.toContain('view')
  })

  it('废弃的跳过，用前一个；都废弃了就不列', async () => {
    const deprecated = { deprecated: '有问题' }
    const versions = { pinia: { ...PINIA, '3.0.5': deprecated } }
    expect(await listed(create({ versions }))).toContain('pinia compatible ^3.0.4')
    const all = { pinia: { '3.0.3': {}, '3.0.4': deprecated, '4.1.1': {} } }
    expect(await listed(create({ versions: all }))).toEqual(['pinia major ^4.1.1'])
  })

  it('发布不够久的（minimumReleaseAge）不列；在 minimumReleaseAgeExclude 里的照样列', async () => {
    const versions = {
      pinia: { ...PINIA, '3.0.4': { time: ago(10) }, '3.0.5': { time: ago(0.5) } },
    }
    const latest = (exclude?: string[]): Promise<string[]> =>
      listed(
        create({
          versions,
          settings: { minimumReleaseAge: 1440, minimumReleaseAgeExclude: exclude },
        }),
      )
    expect(await latest()).toContain('pinia compatible ^3.0.4')
    expect(await latest(['pin*'])).toContain('pinia compatible ^3.0.5')
    expect(await latest(['pinia@3.0.4 || 3.0.5'])).toContain('pinia compatible ^3.0.5')
    expect(await latest(['pinia@3.0.6', 'vue'])).toContain('pinia compatible ^3.0.4')
  })

  it('查不到：大版本照常列，提醒自己确认', async () => {
    const root = create({ unviewable: ['pinia'] })
    const { stdout, stderr } = await runDependencies(root, [])
    expect(stdout).toContain('^4.1.1')
    expect(stderr).toContain('自己确认这些依赖在现在的大版本里有没有新版本：pinia')
  })

  it('几个包写了不同的大版本：各升各的，冲突也各按各的版本算', async () => {
    const nanoid = {
      '3.3.0': {},
      '3.3.20': {},
      '4.0.0': {},
      // 只有 b 会升到它：a 装的旧 peer 不能把 a 的也拦下，b 的要拦下
      '4.0.2': { peerDependencies: { peer: '^2.0.0' } },
      '6.0.2': {},
    }
    const manifest = (name: string, range: string) => ({
      name,
      dependencies: { nanoid: range, peer: '^1.0.0' },
    })
    const files = {
      'packages/a/package.json': manifest('a', '^3.3.0'),
      'packages/b/package.json': manifest('b', '^4.0.0'),
    }
    const peer = { version: '1.0.0' }
    const installed = {
      'packages/a': { nanoid: { version: '3.3.0' }, peer },
      'packages/b': { nanoid: { version: '4.0.0' }, peer },
    }
    const latest = { nanoid: '6.0.2' }
    const { '4.0.2': _, ...rest } = nanoid
    const free = repository(
      { latest, versions: { nanoid: { ...rest, '4.0.2': {} } } },
      files,
      installed,
    )
    expect(await listed(free)).toEqual([
      'nanoid compatible ^3.3.20 ^4.0.2',
      'nanoid major ^6.0.2 ^6.0.2',
    ])
    await runDependencies(free, ['update', '--minor'])
    expect(dependenciesOf(free, 'packages/a')).toMatchObject({ nanoid: '^3.3.20' })
    expect(dependenciesOf(free, 'packages/b')).toMatchObject({ nanoid: '^4.0.2' })

    const blocked = repository({ latest, versions: { nanoid } }, files, installed)
    const { stdout } = await runDependencies(blocked, [])
    expect(stdout).toContain('nanoid 4.0.2 要求 peer ^2.0.0，现在是 1.0.0')
  })

  it('特意留在旧的大版本里的 catalog：在它自己的大版本里照常升', async () => {
    const file = [
      "packages: ['packages/*']",
      'catalog:',
      '  vue: ^3.4.0',
      'catalogs:',
      '  vue2:',
      '    vue: ^2.7.0',
      '',
    ].join('\n')
    const root = repository(
      {
        latest: { vue: '3.5.0' },
        versions: { vue: { '2.7.0': {}, '2.7.16': {}, '3.4.0': {}, '3.5.0': {} } },
      },
      {
        'pnpm-workspace.yaml': file,
        'packages/a/package.json': { name: 'a', dependencies: { vue: 'catalog:' } },
        'packages/b/package.json': { name: 'b', dependencies: { vue: 'catalog:vue2' } },
      },
    )
    const { stderr } = await runDependencies(root, ['update', 'vue', '--minor'])
    expect(read(root, 'pnpm-workspace.yaml')).toBe(
      file.replace('^3.4.0', '^3.5.0').replace('^2.7.0', '^2.7.16'),
    )
    expect(stderr).not.toContain('手动')
  })
})

describe('update', () => {
  it.each([
    [['--minor'], '^3.0.4'],
    [['pinia', '--minor'], '^3.0.4'],
    [['pinia'], '^4.1.1'],
    [['--all'], '^4.1.1'],
  ])('%j → %s', async (argv, expected) => {
    const root = create()
    const { exitCode, stderr } = await runDependencies(root, ['update', ...argv])
    expect(exitCode, stderr).toBe(0)
    expect(dependenciesOf(root, 'packages/a')).toEqual({ pinia: expected })
  })

  it('大版本会冲突：报错里告诉可以加 --minor', async () => {
    const root = repository(
      {
        latest: { pinia: '4.1.1' },
        versions: { pinia: PINIA },
        manifests: { pinia: { peerDependencies: { vue: '^4' } } },
      },
      {
        'packages/a/package.json': { name: 'a', dependencies: { pinia: '^3.0.3', vue: '^3.0.0' } },
      },
      { 'packages/a': { pinia: { version: '3.0.3' }, vue: { version: '3.0.0' } } },
    )
    const { exitCode, stderr } = await runDependencies(root, ['update', 'pinia'])
    expect(exitCode).toBe(2)
    expect(stderr).toContain('加上 --minor 只升到现在的大版本里最新的：pinia。')
  })

  it('在终端里选：两条分开列，默认勾上不跨大版本的；都勾上时升到大版本', async () => {
    const root = create()
    const { screen } = await inFakeTerminal(
      (terminal) => runDependencies(root, ['update'], { terminal }),
      [{ until: '升级哪些依赖', keys: [KEYS.enter] }],
    )
    expect(screen).toContain('pinia  ^3.0.3 → ^4.1.1  大版本')
    expect(dependenciesOf(root, 'packages/a')).toEqual({ pinia: '^3.0.4' })

    const both = create()
    await inFakeTerminal(
      (terminal) => runDependencies(both, ['update'], { terminal }),
      [{ until: '升级哪些依赖', keys: [KEYS.down, KEYS.space, KEYS.enter] }],
    )
    expect(dependenciesOf(both, 'packages/a')).toEqual({ pinia: '^4.1.1' })
  })
})
