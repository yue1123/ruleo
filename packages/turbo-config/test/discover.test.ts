/**
 * 端到端：在临时仓库里真实运行 turbo（query、dry run）和 tsc --showConfig。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, renameSync } from 'node:fs'

import type { DiscoverResult } from '../src/types.ts'

import { discover } from '../src/discover.ts'
import { formatReport } from '../src/report.ts'
import { DiscoverError } from '../src/settings.ts'
import { CLI, workspace, packageJson } from './helpers.ts'

/** `包名#脚本名 → 结论` */
function verdicts(result: DiscoverResult) {
  return Object.fromEntries(
    result.scripts.map((script) => [`${script.package}#${script.script}`, script.verdict]),
  )
}

describe('discover', () => {
  it('对照 turbo 实际生效的配置给出结论', async () => {
    const root = workspace({
      'package.json': packageJson(
        'root',
        { verify: 'turbo run lint', 'lint:root': 'eslint .' },
        { packageManager: 'pnpm@10.18.1' },
      ),
      'turbo.json': {
        tasks: {
          build: { outputs: [] },
          dev: { cache: false, persistent: true },
          lint: {},
          'lint:fix': {},
        },
      },
      'packages/app/package.json': packageJson('app', {
        build: 'vite build',
        dev: 'vite',
        lint: 'eslint .',
        'lint:fix': 'eslint . --fix',
        test: 'vitest run',
        gen: 'node scripts/gen.ts',
        prepare: 'lefthook install',
      }),
    })
    const result = await discover({ cwd: root })
    expect(verdicts(result)).toEqual({
      '//#verify': 'skip',
      '//#lint:root': 'suggest',
      'app#build': 'suspicious',
      'app#dev': 'ok',
      'app#lint': 'ok',
      'app#lint:fix': 'suspicious',
      'app#test': 'suggest',
      'app#gen': 'unknown',
      'app#prepare': 'skip',
    })
    expect(result.packageCount).toBe(2)
  })

  it('读包级 turbo.json 覆盖后的配置；子目录里运行也能找到仓库根目录', async () => {
    const root = workspace({
      'turbo.json': { tasks: { build: { outputs: ['dist/**'] } } },
      'packages/docs/package.json': packageJson('docs', { build: 'vitepress build' }),
      'packages/docs/turbo.json': {
        extends: ['//'],
        tasks: { build: { outputs: ['.vitepress/dist/**'] } },
      },
      'packages/lib/package.json': packageJson('lib', { build: 'tsdown' }),
    })
    const result = await discover({ cwd: `${root}/packages/docs` })
    expect(verdicts(result)).toEqual({ 'docs#build': 'ok', 'lib#build': 'ok' })
  })

  it('仓库嵌在另一个仓库里时（如 git worktree），用最近的根目录', async () => {
    const outer = workspace({
      'packages/outer/package.json': packageJson('outer', { test: 'vitest run' }),
    })
    const inner = workspace({
      'packages/inner/package.json': packageJson('inner', { test: 'vitest run' }),
    })
    const nested = path.join(outer, 'worktrees/inner')
    mkdirSync(path.dirname(nested), { recursive: true })
    renameSync(inner, nested)
    const result = await discover({ cwd: path.join(nested, 'packages/inner') })
    expect(Object.keys(verdicts(result))).toEqual(['inner#test'])
  })

  it('tsc 按 tsconfig 实际生效的设置判断（含 extends）', async () => {
    const root = workspace({
      'turbo.json': { tasks: { typecheck: {}, compile: {} } },
      'packages/a/package.json': packageJson('a', {
        typecheck: 'tsc -p tsconfig.check.json',
        compile: 'tsc',
      }),
      'packages/a/tsconfig.base.json': { compilerOptions: { noEmit: true } },
      'packages/a/tsconfig.check.json': { extends: './tsconfig.base.json', include: ['src'] },
      'packages/a/tsconfig.json': {
        compilerOptions: { outDir: './lib', declaration: true, declarationDir: 'types' },
        include: ['src'],
      },
      'packages/a/src/index.ts': 'export const a = 1\n',
    })
    const result = await discover({ cwd: root })
    const byScript = Object.fromEntries(result.scripts.map((script) => [script.script, script]))
    expect(byScript.typecheck?.classification.category).toBe('check')
    expect(byScript.compile?.classification.outputs).toEqual(['lib/**', 'types/**'])
    expect(byScript.compile?.verdict).toBe('suspicious')
  })

  it('package.json 里的人工判断生效：根目录的 tools 作用于所有包', async () => {
    const root = workspace({
      'package.json': packageJson(
        'root',
        {},
        { packageManager: 'pnpm@10.18.1', turboDiscover: { tools: { 'my-gen': 'side-effect' } } },
      ),
      'packages/a/package.json': packageJson(
        'a',
        { gen: 'my-gen', codegen: 'node gen.ts' },
        {
          turboDiscover: { scripts: { codegen: { category: 'build', outputs: ['generated/**'] } } },
        },
      ),
    })
    const result = await discover({ cwd: root })
    expect(verdicts(result)).toEqual({ 'a#gen': 'ok', 'a#codegen': 'suggest' })
    expect(result.fixes).toEqual([
      expect.objectContaining({
        entries: { codegen: { outputs: ['generated/**'] } },
        file: 'turbo.json',
      }),
    ])
  })

  it('人工判断写错时报错，指出是哪个文件', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson(
        'a',
        { gen: 'x' },
        { turboDiscover: { scripts: { gen: 'build' } } },
      ),
    })
    await expect(discover({ cwd: root })).rejects.toThrow(DiscoverError)
    await expect(discover({ cwd: root })).rejects.toThrow(
      'packages/a/package.json 的 turboDiscover.scripts.gen',
    )
  })

  it('报告：第一行是结论，每节附改法', async () => {
    const root = workspace({
      'turbo.json': { tasks: { 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', {
        'lint:fix': 'eslint . --fix',
        test: 'vitest run',
      }),
    })
    const report = formatReport(await discover({ cwd: root }))
    expect(report.split('\n', 1)[0]).toBe(
      'turbo 配置里有 1 个脚本的配置和它实际做的事对不上，按下面「配置可疑」的改法修改。',
    )
    expect(report).toContain('a#lint:fix  有副作用')
    expect(report).toContain('问题：会改源码或有副作用，但开了缓存：命中缓存时整个任务会被跳过')
    expect(report).toContain('"lint:fix": {\n          "cache": false\n        }')
    expect(report).toContain('建议加入 turbo：值得缓存，但还没声明（1）')
  })
})

describe('命令行', () => {
  const runCli = (cwd: string, ...parameters: string[]) =>
    spawnSync(process.execPath, [CLI, ...parameters], { cwd, encoding: 'utf8' })

  it('--check：有配置可疑时以 1 退出，没有时以 0 退出', () => {
    const bad = workspace({
      'turbo.json': { tasks: { build: {} } },
      'packages/a/package.json': packageJson('a', { build: 'vite build' }),
    })
    expect(runCli(bad, '--check').status).toBe(1)
    expect(runCli(bad).status).toBe(0)

    const good = workspace({
      'packages/a/package.json': packageJson('a', { test: 'vitest run', gen: 'node gen.ts' }),
    })
    // 建议加入、需要人判断都不算失败
    expect(runCli(good, '--check').status).toBe(0)
  })

  it('--json 输出完整结果', () => {
    const root = workspace({ 'packages/a/package.json': packageJson('a', { test: 'vitest run' }) })
    const output = JSON.parse(runCli(root, '--json').stdout) as DiscoverResult
    expect(output.scripts).toEqual([
      expect.objectContaining({ script: 'test', verdict: 'suggest' }),
    ])
  })

  it('配置写错时以 2 退出，只输出说明', () => {
    const root = workspace({
      'packages/a/package.json': packageJson('a', {}, { turboDiscover: { other: {} } }),
    })
    const result = runCli(root)
    expect(result.status).toBe(2)
    expect(result.stderr.trim()).toBe(
      'packages/a/package.json 的 turboDiscover 只能写 scripts 和 tools，去掉 other。',
    )
  })
})
