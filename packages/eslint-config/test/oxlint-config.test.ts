/**
 * oxlint 配置的定位：包自带的配置随包发布，ESLint 对照的是使用方根目录的 .oxlintrc.json。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'

import { defineConfig, findOxlintConfig, OXLINT_CONFIG_PATH } from '../src/index.ts'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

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
})
