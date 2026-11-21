/**
 * 发布产物：本包只有 CSS，不构建，发布的就是 src/。
 * 这里打包后放进临时项目的 node_modules，用包名 `@import`，确认 exports 能被 Tailwind 解析、输出与源码一致。
 *
 * 临时项目建在本包的 node_modules/.cache/ 下：tailwindcss 沿目录向上就能在本包的 node_modules 里找到，不需要联网。
 */

import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, mkdirSync, readdirSync, mkdtempSync, readFileSync } from 'node:fs'

import { build, PKG_ROOT } from './helpers.ts'

const project = { root: '' }

describe('发布产物', () => {
  beforeAll(() => {
    const cache = path.join(PKG_ROOT, 'node_modules/.cache')
    mkdirSync(cache, { recursive: true })
    const root = mkdtempSync(path.join(cache, 'package-test-'))
    project.root = root
    execFileSync('pnpm', ['pack', '--pack-destination', root], { cwd: PKG_ROOT, stdio: 'pipe' })
    const tarball = readdirSync(root).find((name) => name.endsWith('.tgz'))!
    const target = path.join(root, 'node_modules/@ruleo/tailwind-config')
    mkdirSync(target, { recursive: true })
    execFileSync('tar', ['-xzf', path.join(root, tarball), '-C', target, '--strip-components=1'])
  }, 60_000)

  afterAll(() => {
    rmSync(project.root, { recursive: true, force: true })
  })

  it('包里有 exports 指向的 CSS 和它引入的文件', () => {
    const packageRoot = path.join(project.root, 'node_modules/@ruleo/tailwind-config')
    const files = readdirSync(path.join(packageRoot, 'src'))
    expect(files).toEqual(expect.arrayContaining(['index.css', 'hit-area.css']))
    const packageJson = JSON.parse(
      readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
    ) as {
      exports: unknown
    }
    expect(packageJson.exports).toEqual({
      '.': { style: './src/index.css', default: './src/index.css' },
    })
  })

  it('用包名 @import，输出与源码一致', async () => {
    const candidates = ['hit-x-2', 'hit-y-[4px]', 'hit-3', 'debug-hit']
    const installed = await build(candidates, {
      base: project.root,
      entry: '@ruleo/tailwind-config',
    })
    expect(installed).toContain('.hit-x-2:after')
    expect(installed).toBe(await build(candidates))
  })
})
