/**
 * 分类和 turbo 实际配置对照：结论和改法。端到端的同类场景见 discover.test.ts。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import type { Candidate } from '../../src/plugins/turbo-discover/evaluate.ts'
import type {
  Verdict,
  Category,
  ScriptReport,
  DeclaredTask,
} from '../../src/plugins/turbo-discover/types.ts'

import { judge, buildFixes } from '../../src/plugins/turbo-discover/evaluate.ts'

function candidate(
  category: Category,
  {
    declared,
    outputs = [],
    package: name = 'a',
    script = 'task',
  }: {
    declared?: Partial<DeclaredTask>
    outputs?: string[]
    package?: string
    script?: string
  } = {},
): Candidate {
  const result: Candidate = {
    classification: { category, outputs, reasons: [] },
    command: '',
    directory: name === '//' ? '' : `packages/${name}`,
    package: name,
    script,
  }
  if (declared) result.declared = { cache: true, outputs: [], persistent: false, ...declared }
  return result
}

function report(...parameters: Parameters<typeof candidate>): ScriptReport {
  const value = candidate(...parameters)
  return { ...value, ...judge(value) }
}

describe('judge', () => {
  it.each([
    ['check', undefined, [], 'suggest'],
    ['check', {}, [], 'ok'],
    ['build', undefined, ['dist/**'], 'suggest'],
    ['build', { outputs: ['dist/**'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['**'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['out/**/*'] }, ['out/sub/**'], 'ok'],
    // 同一个目录的几种写法，turbo 都认；最后一种是 $TURBO_ROOT$ 展开以后的样子
    ['build', { outputs: ['./dist/**'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['dist'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['dist/'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['../../packages/a/dist/**'] }, ['dist/**'], 'ok'],
    ['build', { outputs: ['dist/index.js'] }, ['dist/**'], 'suspicious'],
    ['build', { outputs: ['../../packages/b/dist/**'] }, ['dist/**'], 'suspicious'],
    ['build', { outputs: [] }, ['dist/**'], 'suspicious'],
    ['build', { outputs: ['dist/*.js'] }, ['dist/**'], 'suspicious'],
    ['build', { cache: false }, ['dist/**'], 'ok'],
    ['persistent', undefined, [], 'ok'],
    ['persistent', { cache: false, persistent: true }, [], 'ok'],
    ['persistent', { cache: false }, [], 'suspicious'],
    ['persistent', { persistent: true }, [], 'suspicious'],
    ['side-effect', undefined, [], 'ok'],
    ['side-effect', { cache: false }, [], 'ok'],
    ['side-effect', {}, [], 'suspicious'],
    ['unknown', undefined, [], 'unknown'],
    ['unknown', {}, [], 'ok'],
    ['skip', {}, [], 'skip'],
  ] as [Category, Partial<DeclaredTask> | undefined, string[], Verdict][])(
    '%s，声明为 %j，产出 %j → %s',
    (category, declared, outputs, verdict) => {
      expect(
        judge(candidate(category, declared ? { declared, outputs } : { outputs })).verdict,
      ).toBe(verdict)
    },
  )

  it('outputs 不全时写明缺了哪些', () => {
    const result = judge(
      candidate('build', { declared: { outputs: ['dist/**'] }, outputs: ['dist/**', 'types/**'] }),
    )
    expect(result.problem).toContain('会产出 types/**，但 outputs 里没有')
  })
})

describe('buildFixes', () => {
  /** 只有根目录有 turbo.json，里面写了 build 和 fix */
  const turboConfig = (directory: string) => ({
    exists: directory === '',
    file: path.posix.join(directory, 'turbo.json'),
    tasks: new Set(directory === '' ? ['build', 'fix'] : []),
    extendsOthers: false,
  })

  it('新任务：根目录写多数包需要的配置，其余同名脚本在各自包里覆盖', () => {
    const fixes = buildFixes(
      [
        report('build', { outputs: ['dist/**'], package: 'a', script: 'gen' }),
        report('build', { outputs: ['dist/**'], package: 'b', script: 'gen' }),
        report('build', { outputs: ['out/**'], package: 'c', script: 'gen' }),
        report('side-effect', { package: 'd', script: 'gen' }),
        report('unknown', { package: 'e', script: 'gen' }),
      ],
      turboConfig,
    )
    expect(fixes.filter((fix) => fix.for === 'suggest')).toEqual([
      {
        create: false,
        entries: { gen: { outputs: ['dist/**'] } },
        file: 'turbo.json',
        for: 'suggest',
        kind: 'turbo-json',
        notes: ['e 的 gen 还没判断：加上 gen 之后，turbo 也会按这份配置运行它'],
      },
      expect.objectContaining({
        create: true,
        entries: { gen: { outputs: ['out/**'] } },
        file: 'packages/c/turbo.json',
      }),
      expect.objectContaining({
        create: true,
        entries: { gen: { cache: false } },
        file: 'packages/d/turbo.json',
      }),
    ])
    expect(fixes.find((fix) => fix.for === 'unknown')).toEqual(
      expect.objectContaining({
        entries: { gen: { category: '<选一种>', reason: '<为什么这样判断>' } },
        file: 'packages/e/package.json',
        kind: 'package-json',
      }),
    )
  })

  it('配错的任务：所有声明了的同名脚本错得一样时改根目录', () => {
    const fixes = buildFixes(
      [
        report('side-effect', { declared: {}, package: 'a', script: 'fix' }),
        report('side-effect', { declared: {}, package: 'b', script: 'fix' }),
      ],
      turboConfig,
    )
    expect(fixes).toEqual([
      expect.objectContaining({ entries: { fix: { cache: false } }, file: 'turbo.json' }),
    ])
  })

  it('配错的任务：只有部分包错时，在那些包里覆盖，outputs 保留已有的', () => {
    const fixes = buildFixes(
      [
        report('build', {
          declared: { outputs: ['dist/**'] },
          outputs: ['dist/**'],
          package: 'a',
          script: 'build',
        }),
        report('build', {
          declared: { outputs: ['dist/**'] },
          outputs: ['.next/**'],
          package: 'b',
          script: 'build',
        }),
      ],
      turboConfig,
    )
    expect(fixes).toEqual([
      expect.objectContaining({
        create: true,
        entries: { build: { outputs: ['dist/**', '.next/**'] } },
        file: 'packages/b/turbo.json',
      }),
    ])
  })

  it('单包仓库：只写脚本名，turbo 不认 //#脚本名', () => {
    const fixes = buildFixes(
      [report('check', { package: '//', script: 'lint' })],
      turboConfig,
      true,
    )
    expect(fixes[0]?.entries).toEqual({ lint: { outputs: [] } })
  })

  it('根目录的脚本写成 //#脚本名', () => {
    const fixes = buildFixes([report('check', { package: '//', script: 'lint:root' })], turboConfig)
    expect(fixes).toEqual([
      expect.objectContaining({
        entries: { '//#lint:root': { outputs: [] } },
        file: 'turbo.json',
        for: 'suggest',
      }),
    ])
  })
})
