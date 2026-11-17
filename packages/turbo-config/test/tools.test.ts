/**
 * 工具识别表：每个工具常见的写法分到哪一类、产出是什么。
 */

import { it, expect, describe } from 'vitest'

import type { TsconfigInspection } from '../src/tools.ts'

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
    // 检查
    ['eslint .', 'check', []],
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
    // 常驻
    ['vite', 'persistent', []],
    ['vite --port 3000', 'persistent', []],
    ['vite preview', 'persistent', []],
    ['vite build --watch', 'persistent', []],
    ['vitepress dev', 'persistent', []],
    ['vitest', 'persistent', []],
    ['jest --watch', 'persistent', []],
    ['tsc -w', 'persistent', []],
    ['tsdown --watch', 'persistent', []],
    ['next dev', 'persistent', []],
    ['config-inspector --config x.ts', 'persistent', []],
    // 有副作用
    ['eslint . --fix', 'side-effect', []],
    ['oxlint --fix', 'side-effect', []],
    ['prettier --write .', 'side-effect', []],
    ['vitest run -u', 'side-effect', []],
    ['rimraf dist', 'side-effect', []],
    ['pnpm publish', 'side-effect', []],
    ['changeset version', 'side-effect', []],
    ['lefthook install', 'side-effect', []],
    // 看不出来
    ['node scripts/gen.ts', 'unknown', []],
    ['tsx scripts/gen.ts', 'unknown', []],
    ['tsc --build', 'unknown', []],
    ['rollup -c', 'unknown', []],
    ['my-tool', 'unknown', []],
    ['vite build --outDir ../out', 'unknown', []],
    // 不归 turbo 管
    ['turbo run build', 'skip', []],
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
      './node_modules/.bin/vite build',
    ]) {
      expect(await categoryOf(command), command).toBe('build')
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
