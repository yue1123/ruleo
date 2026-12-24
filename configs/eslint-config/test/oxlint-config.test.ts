/**
 * oxlint 配置的定位：包自带的配置随包发布，ESLint 对照的是使用方根目录的 .oxlintrc.json。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

import { PKG_ROOT, OXLINT_BIN } from './helpers.ts'
import { defineConfig, findOxlintConfig, OXLINT_CONFIG_PATH } from '../src/index.ts'

/** 用了 eqeqeq，又有一条没用上的 `eslint-disable eqeqeq` 注释 */
const EQEQEQ_SAMPLE = [
  'export const isSame = (a: number, b: number): boolean => a == b',
  '// eslint-disable-next-line eqeqeq -- 没用上',
  'export const one = 1',
  '',
].join('\n')

/**
 * 在 `cwd` 下真实运行 oxlint 和 ESLint，返回每个文件上 eqeqeq 和「未使用的 eslint-disable」由谁报出
 * （相对 `cwd` 的路径 → `工具:规则`）
 */
async function reportsByFile(cwd: string, files: string[]): Promise<Record<string, string[]>> {
  const reports: Record<string, string[]> = Object.fromEntries(files.map((file) => [file, []]))

  const { stdout } = spawnSync(OXLINT_BIN, ['--format', 'json'], { cwd, encoding: 'utf8' })
  const oxlint = JSON.parse(stdout) as { diagnostics: { code?: string; filename: string }[] }
  for (const { code, filename } of oxlint.diagnostics) {
    if (code === 'eslint(eqeqeq)') reports[filename]?.push('oxlint:eqeqeq')
  }

  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: defineConfig({ tsconfigRootDir: cwd }),
  })
  const results = await eslint.lintFiles(['.'])
  for (const result of results) {
    const file = path.relative(cwd, result.filePath)
    for (const { ruleId } of result.messages) {
      if (ruleId === 'eqeqeq' || ruleId === null) {
        reports[file]?.push(`eslint:${ruleId ?? 'unused-directive'}`)
      }
    }
  }
  return reports
}

describe('oxlint 配置', () => {
  let directory: string
  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'eslint-config-oxlint-'))
  })
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  it('包自带的配置位于包内，随包发布', () => {
    expect(path.relative(PKG_ROOT, OXLINT_CONFIG_PATH)).toBe('oxlintrc.json')
    expect(existsSync(OXLINT_CONFIG_PATH)).toBe(true)
  })

  // eslint-plugin-oxlint 和 oxlint 同步发版，按同一版 oxlint 的规则列表在 ESLint 里关规则（它的 peer 写的是 oxlint ~同一个小版本）
  it('oxlint 和 eslint-plugin-oxlint 是同一个小版本', () => {
    const installed = (name: string): string => {
      const file = path.join(PKG_ROOT, 'node_modules', name, 'package.json')
      return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version
    }
    const minor = (version: string): string => version.split('.').slice(0, 2).join('.')
    const oxlint = installed('oxlint')
    const plugin = installed('eslint-plugin-oxlint')
    expect(
      minor(plugin),
      `装的是 oxlint ${oxlint}、eslint-plugin-oxlint ${plugin}，两个要一起升级到同一个小版本（package.json 里 dependencies 的 eslint-plugin-oxlint，peerDependencies 和 devDependencies 的 oxlint）：错开以后会有规则两个工具都执行，或者都不执行`,
    ).toBe(minor(oxlint))
  })

  it('从 tsconfigRootDir 向上找到最近的 .oxlintrc.json', () => {
    const packageDirectory = path.join(directory, 'packages/a')
    mkdirSync(packageDirectory, { recursive: true })
    writeFileSync(path.join(directory, '.oxlintrc.json'), '{}')
    expect(findOxlintConfig(packageDirectory)).toBe(path.join(directory, '.oxlintrc.json'))

    writeFileSync(path.join(packageDirectory, '.oxlintrc.json'), '{}')
    expect(findOxlintConfig(packageDirectory)).toBe(path.join(packageDirectory, '.oxlintrc.json'))
  })

  it('使用方 extends 包自带的配置，ESLint 关闭 oxlint 执行的规则', () => {
    writeFileSync(
      path.join(directory, '.oxlintrc.json'),
      JSON.stringify({ extends: [OXLINT_CONFIG_PATH], rules: { 'no-debugger': 'off' } }),
    )
    const rules = Object.assign(
      {},
      ...defineConfig({ tsconfigRootDir: directory }).map((c) => c.rules),
    )
    // oxlint 执行的 correctness 规则在 ESLint 中关闭
    expect(rules['for-direction']).toBe('off')
    // 使用方在 oxlint 里关掉的规则，ESLint 继续执行
    expect(rules['no-debugger']).not.toBe('off')
  })

  it('oxlint 执行 react 规则时，ESLint 关掉 @eslint-react 里查同一个问题的规则', async () => {
    writeFileSync(
      path.join(directory, '.oxlintrc.json'),
      JSON.stringify({ extends: [OXLINT_CONFIG_PATH] }),
    )
    const severity = async (isOxlintSplit: boolean): Promise<unknown> => {
      const eslint = new ESLint({
        cwd: directory,
        overrideConfigFile: true,
        overrideConfig: defineConfig({
          tsconfigRootDir: directory,
          react: true,
          oxlint: isOxlintSplit,
        }),
      })
      const config = (await eslint.calculateConfigForFile(path.join(directory, 'src/App.tsx'))) as {
        rules: Record<string, unknown[]>
      }
      return config.rules['@eslint-react/no-missing-key']?.[0]
    }
    // 由 oxlint 的 react/jsx-key 执行
    expect(await severity(true)).toBe(0)
    // 不用 oxlint 时仍由 ESLint 执行
    expect(await severity(false)).toBe(2)
  })

  it('找不到 .oxlintrc.json 时报错并提示如何创建', () => {
    expect(() => defineConfig({ tsconfigRootDir: directory })).toThrow(/extends/)
    expect(() => defineConfig({ tsconfigRootDir: directory, oxlint: false })).not.toThrow()
  })

  it('可以显式指定配置路径（相对 tsconfigRootDir）', () => {
    writeFileSync(
      path.join(directory, 'oxlint.json'),
      JSON.stringify({ extends: [OXLINT_CONFIG_PATH] }),
    )
    expect(() =>
      defineConfig({ tsconfigRootDir: directory, oxlint: './oxlint.json' }),
    ).not.toThrow()
  })

  it('配置在上层目录时，overrides 和 ignorePatterns 的 glob 在两边命中同样的文件', async () => {
    // monorepo 根目录的 .oxlintrc.json，glob 相对根目录写；ESLint 的配置在 app/ 里
    writeFileSync(
      path.join(directory, '.oxlintrc.json'),
      JSON.stringify({
        extends: [OXLINT_CONFIG_PATH],
        overrides: [{ files: ['app/src/legacy/**'], rules: { eqeqeq: 'error' } }],
        ignorePatterns: ['app/src/generated/**'],
      }),
    )
    const app = path.join(directory, 'app')
    const files = ['legacy', 'other', 'generated'].map((name) => `src/${name}/sample.ts`)
    for (const file of files) {
      mkdirSync(path.dirname(path.join(app, file)), { recursive: true })
      writeFileSync(path.join(app, file), EQEQEQ_SAMPLE)
    }

    expect(await reportsByFile(app, files)).toEqual({
      // oxlint 执行 eqeqeq，ESLint 关掉它，也不把压掉它的注释报成未使用
      'src/legacy/sample.ts': ['oxlint:eqeqeq'],
      'src/other/sample.ts': ['eslint:eqeqeq', 'eslint:unused-directive'],
      // 两边都忽略
      'src/generated/sample.ts': [],
    })
  })

  it('显式指定的配置不在上层目录时，glob 必须以 ** 开头', () => {
    const app = path.join(directory, 'app')
    mkdirSync(app)
    const define = (oxlint: string) => () => defineConfig({ tsconfigRootDir: app, oxlint })
    const write = (file: string, config: object): void => {
      mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
      writeFileSync(path.join(directory, file), JSON.stringify(config))
    }

    // 配置在上层目录：可以写相对路径
    write('oxlint.json', { overrides: [{ files: ['app/src/**'], rules: { eqeqeq: 'error' } }] })
    expect(define('../oxlint.json')).not.toThrow()

    write('shared/oxlint.json', { ignorePatterns: ['src/generated/**'] })
    expect(define('../shared/oxlint.json')).toThrow(
      /^@ruleo\/eslint-config：把 .+「src\/generated\/\*\*」改成以 \*\*\/ 开头的写法/,
    )
    write('shared/oxlint.json', { ignorePatterns: ['**/generated/**', '!**/generated/keep.ts'] })
    expect(define('../shared/oxlint.json')).not.toThrow()
  })
})
