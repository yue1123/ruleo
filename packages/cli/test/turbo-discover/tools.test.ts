/**
 * 工具识别表：每个工具常见的写法分到哪一类、产出是什么。
 */

import { it, expect, describe } from 'vitest'

import type { TsconfigInspection } from '../../src/plugins/turbo-discover/tools.ts'

import { classify, categoryOf } from './helpers.ts'

describe('按命令分类', () => {
  it.each([
    // 构建
    ['vite build', 'build', ['dist/**']],
    ['vite build --outDir out/', 'build', ['out/**']],
    ['vite build --outDir=./www', 'build', ['www/**']],
    ['vitepress build', 'build', ['.vitepress/dist/**']],
    ['vitepress build docs', 'build', ['docs/.vitepress/dist/**']],
    ['tsdown', 'build', ['dist/**']],
    ['tsdown -d lib', 'build', ['lib/**']],
    ['tsup src/index.ts', 'build', ['dist/**']],
    ['next build', 'build', ['.next/**', '!.next/cache/**']],
    ['nuxt generate', 'build', ['.output/**']],
    ['storybook build', 'build', ['storybook-static/**']],
    ['config-inspector build', 'build', ['.eslint-config-inspector/**']],
    ['rollup -c -d out', 'build', ['out/**']],
    ['tsc --outDir lib', 'build', ['lib/**']],
    ['vitest run --coverage', 'build', ['coverage/**']],
    ['vitest run --coverage --coverage.reportsDirectory=reports', 'build', ['reports/**']],
    ['jest --coverage --coverageDirectory reports', 'build', ['reports/**']],
    ['vite build docs', 'build', ['docs/dist/**']],
    ['vite build docs --outDir out', 'build', ['docs/out/**']],
    ['vite build --sourcemap hidden', 'build', ['dist/**']],
    ['astro build', 'build', ['dist/**']],
    ['astro build --outDir build', 'build', ['build/**']],
    ['astro build --root docs', 'build', ['docs/dist/**']],
    ['tsc --noEmit false --outDir lib', 'build', ['lib/**']],
    // 检查
    ['eslint .', 'check', []],
    ['x18n check', 'check', []],
    ['x18n check --strict --reporter github', 'check', []],
    ['ruleo i18n check', 'check', []],
    ['ru i18n check', 'check', []],
    ['oxlint --deny-warnings', 'check', []],
    ['stylelint "**/*.css"', 'check', []],
    ['prettier --check .', 'check', []],
    ['vitest run', 'check', []],
    ['vitest --run', 'check', []],
    ['jest', 'check', []],
    ['depcruise src', 'check', []],
    ['tsc --noEmit', 'check', []],
    ['playwright test', 'check', []],
    ['lefthook validate', 'check', []],
    ['next lint', 'check', []],
    ['svelte-check', 'check', []],
    ['playwright test --update-snapshots=none', 'check', []],
    // 写成 =false 是明确关掉
    ['vitest --watch=false', 'check', []],
    ['vitest run --watch=false', 'check', []],
    ['vitest --no-watch', 'check', []],
    ['vitest run --coverage=false', 'check', []],
    ['jest --watchAll=false', 'check', []],
    ['eslint . --fix=false', 'check', []],
    ['webpack --watch=false', 'build', ['dist/**']],
    ['vite build --watch=false', 'build', ['dist/**']],
    // 常驻
    ['vite', 'persistent', []],
    ['vite --port 3000', 'persistent', []],
    ['vite preview', 'persistent', []],
    ['vite build --watch', 'persistent', []],
    ['x18n check --watch', 'persistent', []],
    ['x18n ui', 'persistent', []],
    ['vitepress dev', 'persistent', []],
    ['vitest', 'persistent', []],
    ['jest --watch', 'persistent', []],
    ['tsc -w', 'persistent', []],
    ['tsdown --watch', 'persistent', []],
    ['next dev', 'persistent', []],
    ['config-inspector --config x.ts', 'persistent', []],
    ['playwright test --ui', 'persistent', []],
    ['svelte-check --watch', 'persistent', []],
    // 有副作用
    ['eslint . --fix', 'side-effect', []],
    ['oxlint --fix', 'side-effect', []],
    ['prettier --write .', 'side-effect', []],
    ['x18n check --fix', 'side-effect', []],
    ['x18n check --update-baseline', 'side-effect', []],
    ['x18n rename app.title app.heading', 'side-effect', []],
    ['ruleo i18n fill --copy-source', 'side-effect', []],
    ['next lint --fix', 'side-effect', []],
    ['playwright test -u', 'side-effect', []],
    ['playwright test --update-snapshots', 'side-effect', []],
    ['eslint . --fix -o report.json', 'side-effect', []],
    ['vitest run -u', 'side-effect', []],
    ['rimraf dist', 'side-effect', []],
    ['pnpm publish', 'side-effect', []],
    ['changeset version', 'side-effect', []],
    ['lefthook install', 'side-effect', []],
    // 看不出来
    ['node scripts/gen.ts', 'unknown', []],
    ['tsx scripts/gen.ts', 'unknown', []],
    ['tsc --build', 'unknown', []],
    ['eslint . -o report.json', 'unknown', []],
    ['eslint . --output-file=report.json', 'unknown', []],
    ['stylelint "**/*.css" --output-file report.txt', 'unknown', []],
    ['depcruise src -f report.html', 'unknown', []],
    ['rollup -c', 'unknown', []],
    ['my-tool', 'unknown', []],
    ['ruleo deploy:preview web', 'unknown', []],
    ['x18n check --reporter markdown --output summary.md', 'unknown', []],
    ['x18n translators', 'unknown', []],
    ['vite build --outDir ../out', 'unknown', []],
    // 不归 turbo 管
    ['turbo run build', 'skip', []],
    ['ruleo turbo-discover --check', 'skip', []],
    ['ruleo check --changed', 'skip', []],
    ['ru check --changed', 'skip', []],
    ['x18n', 'skip', []],
    ['x18n keys --missing de', 'skip', []],
    ['ruleo i18n get app.title', 'skip', []],
    ['pnpm --filter web build', 'skip', []],
    ['pnpm -r test', 'skip', []],
    ['echo done', 'skip', []],
  ])('%s → %s', async (command, category, outputs) => {
    const result = await classify(command)
    expect({ category: result.category, outputs: result.outputs }).toEqual({ category, outputs })
  })

  it('去掉环境变量、cross-env、npx、pnpm exec、dotenv 前缀', async () => {
    for (const command of [
      'NODE_ENV=production vite build',
      'cross-env NODE_ENV=production vite build',
      'npx -y vite build',
      'pnpm exec vite build',
      'dotenv -e .env.prod -- vite build',
      'dotenv vite build',
      'dotenvx run -f .env.prod -- vite build',
      './node_modules/.bin/vite build',
    ]) {
      expect(await categoryOf(command), command).toBe('build')
    }
  })
})

describe('产出目录的依据：写明是命令行指定的，还是按默认值推断的', () => {
  it.each([
    ['vite build', '按 vite 默认的 dist 推断'],
    ['vite build --outDir out', '产出目录是命令行的 --outDir 指定的'],
    ['vite build --outDir=out', '产出目录是命令行的 --outDir 指定的'],
    ['vitepress build docs --outDir out', '产出目录是命令行的 --outDir 指定的'],
    ['tsdown', '按 tsdown 默认的 dist 推断'],
    ['tsdown -d lib', '产出目录是命令行的 -d 指定的'],
    ['tsup --out-dir lib', '产出目录是命令行的 --out-dir 指定的'],
    ['webpack --output-path build', '产出目录是命令行的 --output-path 指定的'],
    ['storybook build -o public', '产出目录是命令行的 -o 指定的'],
    ['tsc --outDir lib', '产出目录是命令行的 --outDir 指定的'],
  ])('%s：%s', async (command, expected) => {
    const { reasons } = await classify(command)
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toContain(expected)
    if (expected.includes('命令行')) expect(reasons[0]).not.toContain('默认')
  })
})

describe('子命令前面有参数', () => {
  it.each([
    ['vite -c vite.prod.ts build', 'build'],
    ['vite --mode staging build', 'build'],
    ['vite --config=vite.prod.ts build', 'build'],
    ['vite --force build', 'build'],
    ['vite --port 3000', 'persistent'],
    ['vite --mode staging', 'persistent'],
    ['vitest --config x.ts run', 'check'],
    ['vitest --project unit run', 'check'],
    ['vitest --config x.ts', 'persistent'],
    ['vitepress build --outDir out docs', 'build'],
    ['playwright test --project chromium', 'check'],
    ['next --some-flag value build', 'unknown'],
    ['vite --open build', 'unknown'],
  ])('%s → %s', async (command, category) => {
    expect(await categoryOf(command)).toBe(category)
  })

  it('分不清参数的值和子命令时，依据里写明是哪个参数', async () => {
    const result = await classify('vite --open build')
    expect(result.reasons).toEqual([
      '`vite --open build`：看不出 vite 的 --open 后面的 build 是参数的值还是子命令',
    ])
  })

  it('dotenv 没用 -- 隔开、又带了参数：看不出要运行的命令', async () => {
    for (const command of [
      'dotenv -e .env vite build',
      'dotenv vite build --watch',
      'dotenvx run vite build',
    ]) {
      expect(await categoryOf(command), command).toBe('unknown')
    }
  })
})

describe('tsc / vue-tsc 按 tsconfig 实际生效的设置判断', () => {
  it('noEmit：检查', async () => {
    const result = await classify('tsc -p tsconfig.app.json', { tsconfig: { noEmit: true } })
    expect(result).toEqual({
      category: 'check',
      outputs: [],
      reasons: ['`tsc -p tsconfig.app.json`：tsconfig.app.json 设置了 noEmit，只做类型检查'],
    })
  })

  it('有 outDir：构建，产出 outDir', async () => {
    const result = await classify('vue-tsc', {
      tsconfig: { noEmit: false, outputDirectories: ['lib', 'types'] },
    })
    expect(result.category).toBe('build')
    expect(result.outputs).toEqual(['lib/**', 'types/**'])
  })

  it('命令行写了 --noEmit false：盖掉 tsconfig 的 noEmit，不能当成只做检查', async () => {
    const command = 'tsc --noEmit false --emitDeclarationOnly'
    expect(await categoryOf(command, { tsconfig: { noEmit: true } })).toBe('unknown')
    const result = await classify(command, {
      tsconfig: { noEmit: false, outputDirectories: ['types'] },
    })
    expect(result.outputs).toEqual(['types/**'])
  })

  it('没有 outDir（.js 写在源码旁边）、输出到包外、读不出设置：看不出来', async () => {
    const cases: TsconfigInspection[] = [
      { noEmit: false, outputDirectories: [] },
      { noEmit: false, outputDirectories: ['../dist'] },
      { error: 'error TS5058: The specified path does not exist' },
    ]
    for (const tsconfig of cases) {
      expect(await categoryOf('tsc', { tsconfig })).toBe('unknown')
    }
  })
})
