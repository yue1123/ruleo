/**
 * 端到端：在临时仓库里真实运行 turbo（query、dry run）和 tsc --showConfig。
 */

import path from 'node:path'
import { mkdirSync, renameSync } from 'node:fs'
import { it, vi, expect, describe, onTestFinished } from 'vitest'

import type { DiscoverResult } from '../../src/plugins/turbo-discover/types.ts'

import { runCli } from '../../src/testing.ts'
import { workspace, packageJson } from '../helpers.ts'
import { discover } from '../../src/plugins/turbo-discover/discover.ts'
import { formatReport } from '../../src/plugins/turbo-discover/report.ts'
import { DiscoverError } from '../../src/plugins/turbo-discover/settings.ts'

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

  it('没声明的任务名很长、turbo 的报错把它折成两行时，照样认出来', async () => {
    const long = 'generate:some-really-long-script-name-that-turbo-wraps-across-lines'
    const root = workspace({
      'turbo.json': { tasks: { build: {} } },
      'packages/a/package.json': packageJson('a', { build: 'vite build', [long]: 'eslint .' }),
    })
    const result = await discover({ cwd: root })
    expect(verdicts(result)).toEqual({ 'a#build': 'suspicious', [`a#${long}`]: 'suggest' })
  })

  it('设了 FORCE_COLOR：折行的任务名中间夹着颜色码，照样认出来', async () => {
    vi.stubEnv('FORCE_COLOR', '1')
    onTestFinished(() => {
      vi.unstubAllEnvs()
    })
    const long = 'generate:some-really-long-script-name-that-turbo-wraps-across-lines'
    const root = workspace({
      'turbo.json': { tasks: { lint: {} } },
      'packages/a/package.json': packageJson('a', { lint: 'eslint .', [long]: 'eslint .' }),
    })
    expect(verdicts(await discover({ cwd: root }))).toEqual({
      'a#lint': 'ok',
      [`a#${long}`]: 'suggest',
    })
  })

  it('单包仓库：对照 turbo.json 里写的，没写的不当成声明过', async () => {
    const root = workspace({
      'pnpm-workspace.yaml': undefined,
      'turbo.json': { tasks: { build: {}, dev: {}, 'lint:fix': {}, lint: {} } },
      'package.json': packageJson(
        'single',
        {
          build: 'vite build',
          dev: 'vite',
          'lint:fix': 'eslint . --fix',
          lint: 'eslint .',
          test: 'vitest run',
          gen: 'node gen.ts',
        },
        { packageManager: 'pnpm@10.18.1' },
      ),
    })
    expect(verdicts(await discover({ cwd: root }))).toEqual({
      '//#build': 'suspicious',
      '//#dev': 'suspicious',
      '//#lint:fix': 'suspicious',
      '//#lint': 'ok',
      '//#test': 'suggest',
      '//#gen': 'unknown',
    })
  })

  it('根目录 turbo.jsonc 的注释里提到 "extends"：还是根目录', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'turbo.jsonc':
        '{\n  // 包里的 turbo.json 要写 "extends": ["//"]\n  "tasks": { "lint:fix": {} },\n}\n',
      'packages/a/package.json': packageJson('a', { 'lint:fix': 'eslint . --fix' }),
    })
    const result = await discover({ cwd: path.join(root, 'packages/a') })
    expect(result.root).toBe(root)
    expect(verdicts(result)).toEqual({ 'a#lint:fix': 'suspicious' })
  })

  it('tsc --showConfig 的输出超过 1 MB 也读得出来', async () => {
    const alias = (index: number): [string, string[]] => [
      `@alias/number-${String(index)}`,
      [`./src/some/deep/directory/number-${String(index)}`],
    ]
    const root = workspace({
      'packages/a/package.json': packageJson('a', { typecheck: 'tsc' }),
      'packages/a/index.ts': 'export {}\n',
      'packages/a/tsconfig.json': {
        files: ['index.ts'],
        compilerOptions: {
          noEmit: true,
          paths: Object.fromEntries(Array.from({ length: 12_000 }, (_, index) => alias(index))),
        },
      },
    })
    const { scripts } = await discover({ cwd: root })
    expect(scripts[0]?.classification.category).toBe('check')
  })

  it('根目录和包里的配置文件是 turbo.jsonc 时，改法指向 turbo.jsonc', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'turbo.jsonc': '{\n  // 注释\n  "tasks": { "build": {} }\n}\n',
      'packages/a/package.json': packageJson('a', { build: 'vite build', test: 'vitest run' }),
      'packages/b/package.json': packageJson('b', { build: 'tsdown', test: 'vitest' }),
      'packages/b/turbo.jsonc': '{\n  // 注释\n  "extends": ["//"],\n  "tasks": {}\n}\n',
    })
    const result = await discover({ cwd: path.join(root, 'packages/b') })
    expect(result.root).toBe(root)
    expect(result.fixes.map((fix) => [fix.for, fix.file, fix.create])).toEqual([
      ['suspicious', 'turbo.jsonc', false],
      ['suggest', 'turbo.jsonc', false],
      ['suggest', 'packages/b/turbo.jsonc', false],
    ])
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
    const result = discover({ cwd: root })
    await expect(result).rejects.toThrow(DiscoverError)
    await expect(result).rejects.toThrow('packages/a/package.json 的 turboDiscover.scripts.gen')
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

describe('报告的措辞', () => {
  it('没有配置可疑的、但有建议和要判断的：第一行说出来，不写「没有发现问题」', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson('a', { test: 'vitest run', gen: 'node gen.ts' }),
    })
    const report = formatReport(await discover({ cwd: root }))
    expect(report.split('\n', 1)[0]).toBe(
      '扫描了 2 个包的 2 个脚本，没有配置可疑的；另有 1 个脚本建议加入 turbo、1 个脚本需要人判断，见下文。',
    )
  })

  it('什么都不用改时才写「没有发现问题」', async () => {
    const root = workspace({
      'turbo.json': { tasks: { test: {} } },
      'packages/a/package.json': packageJson('a', { test: 'vitest run' }),
    })
    const report = formatReport(await discover({ cwd: root }))
    expect(report.split('\n', 1)[0]).toBe('扫描了 2 个包的 1 个脚本，turbo 配置没有发现问题。')
  })

  it('人工判断写了 reason：依据里带上它', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson(
        'a',
        { gen: 'node gen.ts' },
        {
          turboDiscover: {
            scripts: { gen: { category: 'side-effect', reason: '写入 src/generated/' } },
          },
        },
      ),
    })
    const report = formatReport(await discover({ cwd: root }), { verbose: true })
    expect(report).toContain(
      '依据：package.json 的 turboDiscover.scripts 里写了它，原因：写入 src/generated/',
    )
  })

  it('需要人判断的改法：写成带 reason 的对象', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson('a', { gen: 'node gen.ts' }),
    })
    const report = formatReport(await discover({ cwd: root }))
    expect(report).toContain('"category": "<选一种>"')
    expect(report).toContain('"reason": "<为什么这样判断>"')
  })
})

/** `--json` 的输出里 turbo-discover 这一项 */
interface JsonItem {
  name: string
  plugin: string
  status: string
  data: DiscoverResult
}

describe('命令行：pnpm ruleo turbo-discover', () => {
  const run = (cwd: string, ...parameters: string[]) =>
    runCli(['turbo-discover', ...parameters], { cwd })

  it('--check：有配置可疑时以 1 退出，没有时以 0 退出', async () => {
    const bad = workspace({
      'turbo.json': { tasks: { build: {} } },
      'packages/a/package.json': packageJson('a', { build: 'vite build' }),
    })
    const checked = await run(bad, '--check')
    expect(checked.exitCode).toBe(1)
    // 不带 --check 只是报告
    const reported = await run(bad)
    expect(reported.exitCode).toBe(0)

    const good = workspace({
      'packages/a/package.json': packageJson('a', { test: 'vitest run', gen: 'node gen.ts' }),
    })
    // 建议加入、需要人判断都不算失败
    const passed = await run(good, '--check')
    expect(passed.exitCode).toBe(0)
  })

  it('文字输出：一行状态，后面是报告；--verbose 列出每个脚本的依据', async () => {
    const root = workspace({
      'turbo.json': { tasks: { test: {} } },
      'packages/a/package.json': packageJson('a', { test: 'vitest run' }),
    })
    const brief = await run(root)
    expect(brief.stdout).toBe(
      [
        '✓ turbo-discover（turbo-discover）',
        '扫描了 2 个包的 1 个脚本，turbo 配置没有发现问题。',
        '',
        '其余 1 个脚本不需要改动（加 --verbose 查看每个脚本的判断依据）。',
        '',
      ].join('\n'),
    )
    const verbose = await run(root, '--verbose')
    expect(verbose.stdout).toContain(
      '  a#test  检查（不产出文件）\n    依据：`vitest run`：运行测试',
    )
  })

  it('--json：data 是完整的发现结果', async () => {
    const root = workspace({ 'packages/a/package.json': packageJson('a', { test: 'vitest run' }) })
    const { stdout } = await run(root, '--json')
    const output = JSON.parse(stdout) as { ok: boolean; items: JsonItem[] }
    expect(output).toMatchObject({
      ok: true,
      items: [{ name: 'turbo-discover', plugin: 'turbo-discover', status: 'ok' }],
    })
    expect(output.items[0]?.data.root).toBe(root)
    expect(output.items[0]?.data.scripts).toEqual([
      expect.objectContaining({ script: 'test', verdict: 'suggest' }),
    ])
  })

  it('turbo 本身报错时以 2 退出，第一行是说明，不输出堆栈', async () => {
    const root = workspace({
      'turbo.json': '{ "tasks": { "build": ',
      'packages/a/package.json': packageJson('a', { build: 'vite build' }),
    })
    const result = await run(root)
    expect(result.exitCode).toBe(2)
    expect(result.stderr.split('\n', 1)[0]).toBe(
      'turbo 运行失败：先在仓库根目录直接运行 turbo（如 turbo run build --dry），按它的报错修好配置后再运行 pnpm ruleo turbo-discover。',
    )
    expect(result.stderr).not.toMatch(/^\s+at /m)

    const { stdout } = await run(root, '--json')
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: 'TURBO_FAILED' } })
  })

  it('配置写错时以 2 退出，只输出说明', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson('a', {}, { turboDiscover: { other: {} } }),
    })
    const result = await run(root)
    expect(result.exitCode).toBe(2)
    expect(result.stderr.trim()).toBe(
      'packages/a/package.json 的 turboDiscover 只能写 scripts 和 tools，去掉 other。',
    )
  })

  it('不在 Turborepo 仓库里：以 2 退出，说明在哪里运行', async () => {
    const root = workspace({ 'turbo.json': undefined })
    const result = await run(root)
    expect(result.exitCode).toBe(2)
    expect(result.stderr.trim()).toBe(
      '没找到 turbo.json（或 turbo.jsonc）：在 Turborepo 仓库里运行 pnpm ruleo turbo-discover。',
    )
  })
})

describe('子命令 check turbo', () => {
  const check = (cwd: string, ...parameters: string[]) =>
    runCli(['check', 'turbo', ...parameters], { cwd })

  it('只有配置可疑算发现问题：列出是哪个脚本，后面附报告', async () => {
    const bad = workspace({
      'turbo.json': { tasks: { 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', {
        'lint:fix': 'eslint . --fix',
        test: 'vitest run',
      }),
    })
    const result = await check(bad)
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('✗ check turbo（turbo-discover）')
    expect(result.stdout).toContain(
      'a#lint:fix 会改源码或有副作用，但开了缓存：命中缓存时整个任务会被跳过 [turbo-discover]',
    )
    expect(result.stdout).toContain('配置可疑：已经在 turbo 里声明')
  })

  it('建议加入、需要人判断都不算：通过，不附报告', async () => {
    const good = workspace({
      'packages/a/package.json': packageJson('a', { test: 'vitest run', gen: 'node gen.ts' }),
    })
    expect(await check(good)).toMatchObject({
      exitCode: 0,
      stdout: '✓ check turbo（turbo-discover）\n',
    })
  })

  it('嵌在另一个 Turborepo 仓库里、自己没有 turbo.json：跳过，不去查外层的', async () => {
    const outer = workspace({
      'turbo.json': { tasks: { 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', { 'lint:fix': 'eslint . --fix' }),
      'sandbox/pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'sandbox/package.json': packageJson('sandbox', {}),
    })
    expect(await check(outer)).toMatchObject({ exitCode: 1 })
    expect(await check(path.join(outer, 'sandbox'))).toMatchObject({
      exitCode: 0,
      stdout: '✓ check turbo（turbo-discover）\n  跳过：没有 turbo.json\n',
    })
  })

  it('不是 Turborepo 仓库时跳过', async () => {
    const root = workspace({ 'turbo.json': undefined })
    expect(await check(root)).toMatchObject({
      exitCode: 0,
      stdout: '✓ check turbo（turbo-discover）\n  跳过：没有 turbo.json\n',
    })
  })
})
