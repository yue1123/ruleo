/**
 * 发布产物：仓库内 bin / exports 指向 src（Node 直接做类型擦除），发布后指向 tsdown 构建的 dist/。
 * 本包运行时只用 Node 内置模块，解压即可运行，不需要安装、不需要联网。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { spawnSync, execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, existsSync, readdirSync, mkdtempSync, readFileSync } from 'node:fs'

import type * as source from '../src/index.ts'

import { PKG_ROOT, workspace, packageJson } from './helpers.ts'

const unpacked = { directory: '' }
/** 解压后的包里的文件 */
function packed(file = ''): string {
  return path.join(unpacked.directory, 'package', file)
}

describe('发布产物', () => {
  beforeAll(() => {
    const directory = mkdtempSync(path.join(tmpdir(), 'turbo-config-package-'))
    unpacked.directory = directory
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 bin 和 exports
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

  it('bin 和 exports 指向构建产物，且文件都在包里', () => {
    const manifest = JSON.parse(readFileSync(packed('package.json'), 'utf8')) as {
      bin: Record<string, string>
      exports: Record<string, Record<string, string>>
    }
    expect(manifest.bin).toEqual({ 'turbo-discover': './dist/cli.mjs' })
    expect(manifest.exports['.']).toEqual({
      types: './dist/index.d.mts',
      default: './dist/index.mjs',
    })
    const files = [...Object.values(manifest.bin), ...Object.values(manifest.exports['.']!)]
    for (const file of files) expect(existsSync(packed(file)), file).toBe(true)
    expect(readFileSync(packed('dist/cli.mjs'), 'utf8')).toMatch(/^#!\/usr\/bin\/env node\n/)
  })

  it('构建出的命令能在仓库里运行，结果与源码一致', async () => {
    const root = workspace({
      'turbo.json': { tasks: { build: {} } },
      'packages/a/package.json': packageJson('a', { build: 'vite build', test: 'vitest run' }),
    })
    const cli = spawnSync(process.execPath, [packed('dist/cli.mjs'), '--json'], {
      cwd: root,
      encoding: 'utf8',
    })
    expect(cli.stderr).toBe('')
    const entry = pathToFileURL(packed('dist/index.mjs')).href
    const built = (await import(entry)) as typeof source
    expect(JSON.parse(cli.stdout)).toEqual(await built.discover({ cwd: root }))
    const { discover } = await import('../src/index.ts')
    expect(await built.discover({ cwd: root })).toEqual(await discover({ cwd: root }))
  })
})
