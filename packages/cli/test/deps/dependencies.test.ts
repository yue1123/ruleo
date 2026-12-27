/** ruleo deps 的三条子命令：进程内运行，pnpm 是假的（helpers.ts），改文件、还原、补丁都是真的 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import type { Registry } from './helpers.ts'
import type { CliRun } from '../../src/testing.ts'

import { compareStrings } from '../../src/index.ts'
import { git, write, commitAll } from '../helpers.ts'
import { KEYS, waitUntil, inFakeTerminal } from '../terminal.ts'
import { read, dataOf, repository, dependenciesOf, runDependencies } from './helpers.ts'

const WORKSPACE = `packages:
  - 'packages/*'

# 为什么统一 vue
catalog:
  vue: ^3.4.0
`

/** vue 写在 catalog 里；ky 直接写；lint 的新旧版本都不允许 typescript 7；zod 的写法不认识 */
const FILES = {
  'pnpm-workspace.yaml': WORKSPACE,
  'packages/a/package.json': {
    name: 'a',
    dependencies: { vue: 'catalog:', ky: '^1.0.0', zod: '>=3 <5' },
  },
  'packages/b/package.json': {
    name: 'b',
    dependencies: { vue: 'catalog:', typescript: '~6.0.0', lint: '^1.0.0', a: 'workspace:*' },
  },
}
const REGISTRY: Registry = {
  latest: { vue: '3.5.0', ky: '2.0.0', typescript: '7.0.0', lint: '1.1.0', zod: '4.0.0' },
  manifests: { lint: { peerDependencies: { typescript: '<7' } } },
}
const INSTALLED = {
  'packages/a': {
    vue: { version: '3.4.0' },
    ky: { version: '1.0.0' },
    zod: { version: '3.0.0' },
  },
  'packages/b': {
    vue: { version: '3.4.0' },
    typescript: { version: '6.0.0' },
    lint: { version: '1.0.0', peerDependencies: { typescript: '<7' } },
  },
}

function create(registry: Registry = REGISTRY, files: Record<string, string> = {}): string {
  return repository(registry, { ...FILES, ...files }, INSTALLED)
}

describe('list', () => {
  it('分成可以直接升、大版本、不能升；写在 catalog 里的指向 catalog', async () => {
    const root = create()
    const { exitCode, stdout } = await runDependencies(root, ['--json'])
    expect(exitCode).toBe(0)
    expect(dataOf(stdout)).toEqual({
      updates: [
        {
          name: 'ky',
          latest: '2.0.0',
          status: 'major',
          changes: [
            {
              package: 'a',
              dir: 'packages/a',
              field: 'dependencies',
              from: '^1.0.0',
              to: '^2.0.0',
            },
          ],
        },
        expect.objectContaining({ name: 'lint', status: 'compatible' }),
        expect.objectContaining({
          name: 'typescript',
          status: 'blocked',
          reason: 'lint 1.1.0 要求 typescript <7',
        }),
        {
          name: 'vue',
          latest: '3.5.0',
          status: 'compatible',
          changes: [{ catalog: 'default', from: '^3.4.0', to: '^3.5.0' }],
        },
      ],
      manual: [
        {
          name: 'zod',
          latest: '4.0.0',
          places: [
            {
              package: 'a',
              dir: 'packages/a',
              field: 'dependencies',
              range: '>=3 <5',
              reason: 'unrecognized',
            },
          ],
        },
      ],
      ignored: [],
    })
    // 只读
    expect(read(root, 'calls.log')).not.toContain('install')
  })

  it('文字输出：每一段的标题和接着怎么做', async () => {
    const files = {
      'pnpm-workspace.yaml': `${WORKSPACE}updateConfig:\n  ignoreDependencies:\n    - react\n`,
    }
    const { stdout } = await runDependencies(create(REGISTRY, files), [])
    expect(stdout).toContain('可以直接升 · 几个包共用（1）\n  vue  ^3.4.0  →  ^3.5.0  catalog\n')
    expect(stdout).toContain('可以直接升 · 各个包（1）\n└── b\n    └── lint  ^1.0.0  →  ^1.1.0\n')
    expect(stdout).toContain('大版本，升之前看 changelog · 各个包（1）\n')
    expect(stdout).toContain('暂时不能升 · 各个包（1）\n')
    expect(stdout).toContain('要手动改（1）\n')
    expect(stdout).toContain('没有查 ignoreDependencies 里的：react')
  })

  it('有版本要求看不懂：照样列成可以升，在 stderr 提醒没有检查', async () => {
    const root = repository({ latest: { vue: '3.5.0' } }, FILES, {
      'packages/b': {
        vue: { version: '3.4.0' },
        lint: { version: '1.0.0', peerDependencies: { vue: '^2 | ^3' } },
      },
    })
    const { exitCode, stdout, stderr } = await runDependencies(root, [])
    expect(exitCode).toBe(0)
    expect(stdout).toContain('可以直接升 · 几个包共用（1）')
    expect(stderr).toContain('lint 1.0.0 对 vue 的要求写成了 "^2 | ^3"')
  })

  it('新版本没写 peerDependencies 和 engines：不是没查到，不警告', async () => {
    const { stderr } = await runDependencies(create({ latest: { ky: '2.0.0' } }), [])
    expect(stderr).toBe('')
  })

  it('pnpm 没给出新版本的要求：照样列出来，提醒没有检查冲突', async () => {
    const root = create({ latest: { ky: '2.0.0' }, isManifestMissing: true })
    const { exitCode, stdout, stderr } = await runDependencies(root, [])
    expect(exitCode).toBe(0)
    expect(stdout).toContain('ky  ^1.0.0  →  ^2.0.0')
    expect(stderr).toContain('ky，没查到新版本的 peerDependencies 和 engines')
  })

  it('几个包共用的单独一组，其余按包排成树；每个依赖只出现一次，各支的版本对齐', async () => {
    const root = repository(
      { latest: { vue: '3.5.0', ky: '1.10.0', zod: '4.1.0', knip: '6.1.0' } },
      {
        'package.json': { name: 'root', private: true, devDependencies: { knip: '^6.0.0' } },
        'packages/a/package.json': { name: 'a', dependencies: { vue: '^3.4.0', ky: '^1.9.0' } },
        'packages/b/package.json': { name: 'b', dependencies: { vue: '^3.4.0', zod: '^4.0.0' } },
      },
    )
    const { stdout } = await runDependencies(root, [])
    expect(stdout).toContain(
      [
        '可以直接升 · 几个包共用（1）',
        '  vue  ^3.4.0  →  ^3.5.0  a、b',
        '',
        '可以直接升 · 各个包（3）',
        '├── root',
        '│   └── knip  ^6.0.0  →   ^6.1.0',
        '├── a',
        '│   └── ky    ^1.9.0  →  ^1.10.0',
        '└── b',
        '    └── zod   ^4.0.0  →   ^4.1.0',
        '',
      ].join('\n'),
    )
  })

  it('只有一个包的项目：不分支', async () => {
    const root = repository(
      { latest: { ky: '1.10.0' } },
      {
        'package.json': { name: 'app', dependencies: { ky: '^1.9.0' } },
        'pnpm-workspace.yaml': undefined,
      },
    )
    const { stdout } = await runDependencies(root, [])
    expect(stdout).toContain('可以直接升（1）\n  ky  ^1.9.0  →  ^1.10.0\n')
  })

  it('按名字分批查，每个依赖只查一次；要求随新版本一起查到，不再逐个查', async () => {
    const names = Array.from({ length: 25 }, (_, index) => `lib-${String(index).padStart(2, '0')}`)
    const root = repository(
      { latest: Object.fromEntries(names.map((name) => [name, '1.1.0'])) },
      {
        'packages/a/package.json': {
          name: 'a',
          dependencies: Object.fromEntries(names.map((name) => [name, '^1.0.0'])),
        },
      },
    )
    const { stdout } = await runDependencies(root, [])
    expect(stdout).toContain('可以直接升 · 各个包（25）')
    const calls = read(root, 'calls.log').trim().split('\n')
    expect(calls).toHaveLength(3)
    const prefix = 'outdated -r --long --format json '
    expect(calls.every((call) => call.startsWith(prefix))).toBe(true)
    expect(
      calls.flatMap((call) => call.slice(prefix.length).split(' ')).toSorted(compareStrings),
    ).toEqual(names)
  })

  it('终端里标出变化的部分：大版本红、次版本青、修订号绿，0.x 都是红', async () => {
    const versions = {
      major: ['^18.3.1', '19.2.7'],
      minor: ['~8.0.1', '8.1.0'],
      patch: ['4.1.5', '4.1.9'],
      zero: ['^0.3.1', '0.3.2'],
    } as const
    const entries = Object.entries(versions)
    const root = repository(
      { latest: Object.fromEntries(entries.map(([name, [, latest]]) => [name, latest])) },
      {
        'packages/a/package.json': {
          name: 'a',
          dependencies: Object.fromEntries(entries.map(([name, [from]]) => [name, from])),
        },
      },
    )
    const { stdout } = await runDependencies(root, [], { stdoutIsTTY: true })
    const red = (text: string): string => `\u{1B}[31m${text}\u{1B}[39m`
    expect(stdout).toContain(`→  ^${red('19.2.7')}`)
    expect(stdout).toContain('→  ~8.\u{1B}[36m1.0\u{1B}[39m')
    expect(stdout).toContain('4.1.\u{1B}[32m9\u{1B}[39m')
    expect(stdout).toContain(`^0.3.${red('2')}`)
    // 不接终端（agent、管道）时没有颜色码
    const { stdout: plain } = await runDependencies(root, [])
    expect(plain).not.toContain('\u{1B}')
  })

  it('查询失败：报 pnpm 的错，不给出查到一半的结果', async () => {
    const root = create({ ...REGISTRY, queryError: 'ERR_PNPM_FETCH_401' })
    const { exitCode, stdout, stderr } = await runDependencies(root, [])
    expect({ exitCode, stdout }).toEqual({ exitCode: 2, stdout: '' })
    expect(stderr).toContain('ERR_PNPM_FETCH_401')
  })

  it('都是最新的', async () => {
    const { exitCode, stdout } = await runDependencies(create({ latest: {} }), [])
    expect(exitCode).toBe(0)
    expect(stdout).toContain('依赖都是最新的。')
  })
})

describe('读得到什么、读不到什么', () => {
  const PLUGIN = { version: '1.0.0', peerDependencies: { typescript: '<7' } }
  const files = {
    'packages/a/package.json': {
      name: 'a',
      dependencies: { typescript: '~6.0.0', plugin: '^1.0.0' },
    },
  }
  const registry = { latest: { typescript: '7.0.0' } }

  it('依赖都装在根目录（nodeLinker: hoisted）：照样查得出冲突', async () => {
    const root = repository(registry, files, {
      '.': { typescript: { version: '6.0.0' }, plugin: PLUGIN },
    })
    const { stdout, stderr } = await runDependencies(root, [])
    expect(stdout).toContain('plugin 1.0.0 要求 typescript <7')
    expect(stderr).toBe('')
  })

  it('还没安装：提醒没有检查冲突', async () => {
    const { stderr } = await runDependencies(repository(registry, files), [])
    expect(stderr).toContain('先运行 pnpm install 再看有没有冲突：plugin、typescript 没有装')
  })

  it('pnpm 在 JSON 前面打了警告：跳过；打了报错：不当成查到了', async () => {
    const installed = { 'packages/a': { typescript: { version: '6.0.0' }, plugin: PLUGIN } }
    const noisy = (noise: string): Promise<CliRun> =>
      runDependencies(repository({ ...registry, noise }, files, installed), [])
    const warned = await noisy('packages/a  |  WARN  Unsupported engine: wanted: {"node":">=99"}')
    expect(warned.exitCode).toBe(0)
    expect(warned.stdout).toContain('暂时不能升 · 各个包（1）')
    // 连不上源时 pnpm 会接着用旧的缓存给出 JSON
    const offline = await noisy(' ERR_PNPM_META_FETCH_FAIL  GET https://x/ms: ECONNREFUSED')
    expect(offline.exitCode).toBe(2)
    expect(offline.stderr).toContain('检查网络')
  })
})

describe('同一个依赖在几处要留在不同的版本', () => {
  it('写了名字的 catalog 比别处低一个大版本：不升，说要手动改；默认的照常算小版本', async () => {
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
      { latest: { vue: '3.5.0' } },
      {
        'pnpm-workspace.yaml': file,
        'packages/a/package.json': { name: 'a', dependencies: { vue: 'catalog:' } },
        'packages/b/package.json': {
          name: 'b',
          dependencies: { vue: 'catalog:vue2', legacy: '^1.0.0' },
        },
      },
      {
        'packages/a': { vue: { version: '3.4.0' } },
        // 只兼容 Vue 2 的插件：b 的 vue 不会动，不能拦下 a 的
        'packages/b': {
          vue: { version: '2.7.0' },
          legacy: { version: '1.0.0', peerDependencies: { vue: '^2.0.0' } },
        },
      },
    )
    const { stdout } = await runDependencies(root, ['--json'])
    expect(dataOf(stdout)).toMatchObject({
      updates: [{ name: 'vue', status: 'compatible', changes: [{ catalog: 'default' }] }],
      manual: [{ name: 'vue', places: [{ catalog: 'vue2', range: '^2.7.0', reason: 'separate' }] }],
    })
    const listed = await runDependencies(root, [])
    expect(listed.stdout).toContain('  vue  catalog:vue2 的 ^2.7.0  最新 3.5.0\n')
    const { stderr } = await runDependencies(root, ['update', 'vue'])
    expect(stderr).toContain('要把 vue 升到 3.5.0 就手动改 catalog:vue2：它比别处低一个大版本')
    expect(read(root, 'pnpm-workspace.yaml')).toBe(file.replace('^3.4.0', '^3.5.0'))
  })

  it('overrides 固定了版本的：不改，说要改 overrides；只管一部分情况的、跟着 catalog 的不算', async () => {
    const root = repository(
      { latest: { ms: '2.1.0', ky: '1.1.0', zod: '4.1.0' } },
      {
        'pnpm-workspace.yaml': [
          "packages: ['packages/*']",
          'catalog:',
          '  zod: ^4.0.0',
          'overrides:',
          '  ms: 2.0.0',
          "  'ky@<1.0.0': ^1.0.0",
          "  zod: 'catalog:'",
          '',
        ].join('\n'),
        'packages/a/package.json': {
          name: 'a',
          dependencies: { ms: '^2.0.0', ky: '^1.0.0', zod: 'catalog:' },
        },
      },
    )
    const { stdout, stderr } = await runDependencies(root, ['update', 'ms', 'ky', 'zod', '--json'])
    expect(dataOf(stdout)).toMatchObject({ updated: [{ name: 'ky' }, { name: 'zod' }] })
    expect(stderr).toContain('要把 ms 升到 2.1.0 就手动改 pnpm 的 overrides')
    expect(dependenciesOf(root, 'packages/a')).toMatchObject({ ms: '^2.0.0', ky: '^1.1.0' })
    const listed = await runDependencies(root, [])
    expect(listed.stdout).toContain('ms  ^2.0.0（overrides 固定了）  最新 2.1.0')
  })

  it('只是用名字给依赖分类的 catalog：大版本照常能升', async () => {
    const root = repository(
      { latest: { vue: '3.5.0' } },
      {
        'pnpm-workspace.yaml': "packages: ['packages/*']\ncatalogs:\n  ui:\n    vue: ^2.7.0\n",
        'packages/a/package.json': { name: 'a', dependencies: { vue: 'catalog:ui' } },
      },
    )
    await runDependencies(root, ['update', 'vue'])
    expect(read(root, 'pnpm-workspace.yaml')).toContain('vue: ^3.5.0')
  })
})

describe('update', () => {
  it('升写明的：catalog 里的改 catalog，包里的 catalog: 和注释不动，然后安装', async () => {
    const root = create()
    const { exitCode, stderr } = await runDependencies(root, ['update', 'vue', 'ky'])
    expect(exitCode, stderr).toBe(0)
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE.replace('^3.4.0', '^3.5.0'))
    expect(dependenciesOf(root, 'packages/a')).toEqual({
      vue: 'catalog:',
      ky: '^2.0.0',
      zod: '>=3 <5',
    })
    expect(read(root, 'calls.log')).toContain('install --no-frozen-lockfile')
  })

  it('--minor 不升大版本；--all 跳过不能升的', async () => {
    const minor = create()
    await runDependencies(minor, ['update', '--minor'])
    expect(dependenciesOf(minor, 'packages/a')).toMatchObject({ ky: '^1.0.0' })
    expect(read(minor, 'pnpm-workspace.yaml')).toContain('vue: ^3.5.0')

    const all = create()
    const { stdout } = await runDependencies(all, ['update', '--all'])
    expect(dependenciesOf(all, 'packages/a')).toMatchObject({ ky: '^2.0.0' })
    expect(dependenciesOf(all, 'packages/b')).toMatchObject({
      typescript: '~6.0.0',
      lint: '^1.1.0',
    })
    expect(stdout).toContain('跳过，暂时不能升 · 各个包（1）')
  })

  it('写明的版本写法认不出来：不改，说清楚写在哪、要手动改', async () => {
    const root = create()
    const { stderr } = await runDependencies(root, ['update', 'zod'])
    expect(stderr).toContain('手动把 zod 升到 4.0.0：a 写的是 >=3 <5，ruleo 不知道升了该怎么写。')
    expect(dependenciesOf(root, 'packages/a')).toMatchObject({ zod: '>=3 <5' })
  })

  it('写明的有一个不能升：一个都不升，说明是谁不允许', async () => {
    const root = create()
    const { exitCode, stderr } = await runDependencies(root, ['update', 'vue', 'typescript'])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain('typescript 7.0.0：lint 1.0.0 要求 typescript <7')
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
  })

  it('安装失败：package.json、pnpm-workspace.yaml、lockfile 都还原', async () => {
    const root = create({ ...REGISTRY, installError: 'ERR_PNPM_IGNORED_BUILDS' })
    const before = read(root, 'packages/a/package.json')
    const { exitCode, stdout } = await runDependencies(root, ['update', 'vue', 'ky', '--json'])
    expect(exitCode).not.toBe(0)
    expect(stdout).toContain('DEPS_INSTALL_FAILED')
    expect(stdout).toContain('ERR_PNPM_IGNORED_BUILDS')
    expect(read(root, 'packages/a/package.json')).toBe(before)
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
    expect(read(root, 'pnpm-lock.yaml')).toBe('# lock\n')
  })

  it('每个包各有一份 lockfile（sharedWorkspaceLockfile: false）：都还原', async () => {
    const root = create(
      { ...REGISTRY, installError: '炸了' },
      { 'packages/a/pnpm-lock.yaml': '# a\n' },
    )
    await runDependencies(root, ['update', 'vue'])
    expect(read(root, 'packages/a/pnpm-lock.yaml')).toBe('# a\n')
  })

  it('安装时被中断：等 pnpm 真的退出再还原，它退出前写的也还原', async () => {
    const root = create({ ...REGISTRY, stopDelay: 200 })
    const abort = new AbortController()
    const running = runDependencies(root, ['update', 'vue'], { signal: abort.signal })
    await waitUntil(() => existsSync(path.join(root, 'installing')))
    abort.abort()
    await running
    // 没等它退出就还原的话，它这时才写，会盖掉还原的内容
    await waitUntil(() => existsSync(path.join(root, 'stopped')))
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
    expect(read(root, 'pnpm-lock.yaml')).toBe('# lock\n')
  })

  it('被中断后 pnpm 迟迟不退出：强制结束它再还原，不超过 ruleo 的宽限期（1 秒）', async () => {
    const root = create({ ...REGISTRY, stopDelay: 5000 })
    const abort = new AbortController()
    const running = runDependencies(root, ['update', 'vue'], { signal: abort.signal })
    await waitUntil(() => existsSync(path.join(root, 'installing')))
    const start = Date.now()
    abort.abort()
    await running
    expect(Date.now() - start).toBeLessThan(900)
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
  })

  it('--patch 不写文件，补丁能用 git apply 应用', async () => {
    const root = create()
    commitAll(root)
    const { stdout } = await runDependencies(root, ['update', 'vue', 'ky', '--patch'])
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
    expect(read(root, 'calls.log')).not.toContain('install')
    write(root, 'update.patch', stdout)
    git(root, 'apply', 'update.patch')
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE.replace('^3.4.0', '^3.5.0'))
    expect(dependenciesOf(root, 'packages/a')).toMatchObject({ ky: '^2.0.0' })
  })

  it('没写名字又没有终端、名字写错、写了两种：报错', async () => {
    const root = create()
    const code = async (...parameters: string[]): Promise<string> => {
      const { stdout } = await runDependencies(root, ['update', ...parameters, '--json'])
      return (JSON.parse(stdout) as { error: { code: string } }).error.code
    }
    expect(await code()).toBe('DEPS_NAMES_REQUIRED')
    expect(await code('veu')).toBe('DEPS_UNKNOWN_DEPENDENCY')
    expect(await code('vue', '--all')).toBe('DEPS_CONFLICTING_OPTIONS')
    expect(await code('--minor', '--all')).toBe('DEPS_CONFLICTING_OPTIONS')
  })

  it('在终端里选：不跨大版本的已经勾上，不能升的不列', async () => {
    const root = create()
    const { exitCode, screen } = await inFakeTerminal(
      (terminal) => runDependencies(root, ['update'], { terminal }),
      [{ until: '升级哪些依赖', keys: [KEYS.enter] }],
    )
    expect(exitCode).toBe(0)
    expect(screen).toContain('ky  ^1.0.0 → ^2.0.0  大版本')
    expect(screen).not.toContain('typescript')
    expect(read(root, 'pnpm-workspace.yaml')).toContain('vue: ^3.5.0')
    expect(dependenciesOf(root, 'packages/a')).toMatchObject({ ky: '^1.0.0' })
  })

  it('取消：什么都不改，退出码 130', async () => {
    const root = create()
    const { exitCode } = await inFakeTerminal(
      (terminal) => runDependencies(root, ['update'], { terminal }),
      [{ until: '升级哪些依赖', keys: [KEYS.escape] }],
    )
    expect(exitCode).toBe(130)
    expect(read(root, 'pnpm-workspace.yaml')).toBe(WORKSPACE)
  })
})

describe('catalog', () => {
  const NOTHING = { latest: {} }
  /** 三个包都用 vue（一样）、两个包用 ky（不一样）、一个包用 zod；c 对 vue 的 peer 不该动 */
  const packages = {
    'packages/a/package.json': { name: 'a', dependencies: { vue: '^3.5.0', ky: '^1.0.0' } },
    'packages/b/package.json': { name: 'b', dependencies: { vue: '^3.5.0', ky: '^1.2.0' } },
    'packages/c/package.json': {
      name: 'c',
      dependencies: { vue: '^3.5.0', zod: '^4.0.0', a: 'workspace:*' },
      peerDependencies: { vue: '^3.0.0' },
    },
  }

  it('把 a、b、c 都写了的 vue 提取到 catalog', async () => {
    const root = repository(NOTHING, packages)
    const { exitCode, stderr } = await runDependencies(root, ['catalog', 'vue'])
    expect(exitCode, stderr).toBe(0)
    expect(read(root, 'pnpm-workspace.yaml')).toBe(
      "packages:\n  - 'packages/*'\n\ncatalog:\n  vue: ^3.5.0\n",
    )
    expect(dependenciesOf(root, 'packages/a')).toEqual({ vue: 'catalog:', ky: '^1.0.0' })
    expect(dependenciesOf(root, 'packages/b')).toMatchObject({ vue: 'catalog:' })
    expect(dependenciesOf(root, 'packages/c')).toMatchObject({ vue: 'catalog:' })
    expect(JSON.parse(read(root, 'packages/c/package.json'))).toMatchObject({
      peerDependencies: { vue: '^3.0.0' },
    })
    expect(read(root, 'calls.log')).toContain('install')
  })

  it('没写名字又没有终端：只列出来，一个包用的不列', async () => {
    const root = repository(NOTHING, packages)
    const { exitCode, stdout } = await runDependencies(root, ['catalog', '--json'])
    expect(exitCode).toBe(0)
    expect(dataOf(stdout)).toMatchObject({
      extracted: [],
      candidates: [
        { name: 'ky', range: '^1.2.0', consistent: false },
        { name: 'vue', range: '^3.5.0', consistent: true },
      ],
    })
    expect(read(root, 'pnpm-workspace.yaml')).not.toContain('catalog')
  })

  it('版本不一致：写明名字时报错并列出各包写的，--all 时跳过，--highest 统一成最高的', async () => {
    const root = repository(NOTHING, packages)
    const refused = await runDependencies(root, ['catalog', 'ky'])
    expect(refused.exitCode).not.toBe(0)
    expect(refused.stderr).toContain('^1.0.0  a')
    expect(refused.stderr).toContain('^1.2.0  b')

    await runDependencies(root, ['catalog', '--all'])
    expect(dependenciesOf(root, 'packages/a')).toEqual({ vue: 'catalog:', ky: '^1.0.0' })

    await runDependencies(root, ['catalog', 'ky', '--highest'])
    expect(dependenciesOf(root, 'packages/a')).toEqual({ vue: 'catalog:', ky: 'catalog:' })
    expect(read(root, 'pnpm-workspace.yaml')).toContain('catalog:\n  ky: ^1.2.0\n  vue: ^3.5.0\n')
  })

  it('统一以后会冲突：照做，但警告是谁不允许', async () => {
    const root = repository(
      NOTHING,
      {
        'packages/a/package.json': { name: 'a', dependencies: { ts: '~6.0.0', lint: '^1.0.0' } },
        'packages/b/package.json': { name: 'b', dependencies: { ts: '~7.0.0' } },
      },
      {
        'packages/a': {
          ts: { version: '6.0.0' },
          lint: { version: '1.0.0', peerDependencies: { ts: '<7' } },
        },
        'packages/b': { ts: { version: '7.0.0' } },
      },
    )
    const { exitCode, stderr } = await runDependencies(root, ['catalog', 'ts', '--highest'])
    expect(exitCode).toBe(0)
    expect(stderr).toContain('检查 ts 统一版本以后能不能用，有冲突：lint 1.0.0 要求 ts <7。')
    expect(dependenciesOf(root, 'packages/a')).toMatchObject({ ts: 'catalog:' })
  })

  it('catalog 里已经有了：一样就只换包里的，不一样算版本不一致；用别的 catalog 的不动', async () => {
    const file = "packages: ['packages/*']\ncatalog:\n  vue: ^3.5.0\n  ky: ^1.0.0\n"
    const root = repository(NOTHING, {
      'pnpm-workspace.yaml': `${file}catalogs:\n  old:\n    vue: ^2.7.0\n`,
      'packages/a/package.json': { name: 'a', dependencies: { vue: 'catalog:', ky: 'catalog:' } },
      'packages/b/package.json': { name: 'b', dependencies: { vue: '^3.5.0', ky: '^1.2.0' } },
      'packages/c/package.json': { name: 'c', dependencies: { vue: 'catalog:old' } },
    })
    await runDependencies(root, ['catalog', '--all'])
    expect(read(root, 'pnpm-workspace.yaml')).toBe(`${file}catalogs:\n  old:\n    vue: ^2.7.0\n`)
    expect(dependenciesOf(root, 'packages/b')).toEqual({ vue: 'catalog:', ky: '^1.2.0' })
    expect(dependenciesOf(root, 'packages/c')).toEqual({ vue: 'catalog:old' })
  })

  it('在终端里选：版本一致的已经勾上', async () => {
    const root = repository(NOTHING, packages)
    const { exitCode, screen } = await inFakeTerminal(
      (terminal) => runDependencies(root, ['catalog'], { terminal }),
      [{ until: '提取哪些依赖', keys: [KEYS.enter] }],
    )
    expect(exitCode).toBe(0)
    expect(screen).toContain('ky  ^1.0.0、^1.2.0 → ^1.2.0  版本不一致，会统一')
    expect(dependenciesOf(root, 'packages/a')).toEqual({ vue: 'catalog:', ky: '^1.0.0' })
  })

  it('只有一个包的项目：报错', async () => {
    const root = repository(NOTHING, { 'pnpm-workspace.yaml': undefined })
    const { stdout } = await runDependencies(root, ['catalog', '--json'])
    expect(stdout).toContain('DEPS_NOT_WORKSPACE')
  })
})
