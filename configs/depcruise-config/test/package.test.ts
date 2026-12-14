/**
 * 发布产物：仓库内 exports 指向 src/index.ts（Node 直接做类型擦除），发布后指向 tsdown 构建的 dist/。
 * Node 不对 node_modules 里的 .ts 做类型擦除，所以这里打包后检查产物能直接 import，且与源码结果一致。
 *
 * 本包运行时没有依赖（dependency-cruiser 只用到类型），解压即可加载，不需要安装、不需要联网。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, existsSync, readdirSync, mkdtempSync, readFileSync } from 'node:fs'

import * as source from '../src/index.ts'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

const unpacked = { directory: '' }

describe('发布产物', () => {
  beforeAll(() => {
    const directory = mkdtempSync(path.join(tmpdir(), 'depcruise-config-package-'))
    unpacked.directory = directory
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 exports
    execFileSync('pnpm', ['pack', '--pack-destination', directory], {
      cwd: PKG_ROOT,
      stdio: 'pipe',
    })
    const tarball = readdirSync(directory).find((name) => name.endsWith('.tgz'))!
    execFileSync('tar', ['-xzf', tarball], { cwd: directory })
  }, 60_000)

  afterAll(() => {
    rmSync(unpacked.directory, { recursive: true, force: true })
  })

  it('exports 指向构建产物，且文件都在包里', () => {
    const root = path.join(unpacked.directory, 'package')
    const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      exports: Record<string, Record<string, string>>
    }
    const entry = packageJson.exports['.']!
    expect(entry).toEqual({ types: './dist/index.d.mts', default: './dist/index.mjs' })
    for (const file of Object.values(entry)) expect(existsSync(path.join(root, file))).toBe(true)
  })

  it('产物能直接 import，结果与源码一致', async () => {
    const entry = path.join(unpacked.directory, 'package/dist/index.mjs')
    const built = (await import(pathToFileURL(entry).href)) as typeof source
    for (const framework of ['vue', 'react'] as const) {
      expect(built.defineConfig({ framework })).toEqual(source.defineConfig({ framework }))
    }
    expect(built.defineConfig({ framework: 'vue', sourceDirectory: 'app' })).toEqual(
      source.defineConfig({ framework: 'vue', sourceDirectory: 'app' }),
    )
  })

  it('产物的 describeConfig 认得产物的 defineConfig 生成的配置，结果与源码一致', async () => {
    const entry = path.join(unpacked.directory, 'package/dist/index.mjs')
    const built = (await import(pathToFileURL(entry).href)) as typeof source
    for (const framework of ['vue', 'react'] as const) {
      const description = built.describeConfig(built.defineConfig({ framework }))
      expect(description?.layers.length).toBeGreaterThan(0)
      expect(description).toEqual(source.describeConfig(source.defineConfig({ framework })))
    }
  })
})
