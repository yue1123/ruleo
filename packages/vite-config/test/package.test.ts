/**
 * 发布产物：仓库内 exports 指向 src/（Node 直接做类型擦除），发布后指向 tsdown 构建的 dist/。
 * 这里打包后检查产物能直接 import，且与源码结果一致。
 *
 * 解压到本包的 node_modules/.cache/ 下：产物 import 的依赖（get-tsconfig、各插件）
 * 沿目录向上就能在本包的 node_modules 里找到，不需要安装、不需要联网。
 */

import type { Plugin, PluginOption } from 'vite'

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import {
  rmSync,
  mkdirSync,
  existsSync,
  readdirSync,
  mkdtempSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'

import { PKG_ROOT } from './helpers.ts'
import * as source from '../src/index.ts'
import * as sourceVitest from '../src/vitest.ts'

const unpacked = { directory: '' }

async function names(options: PluginOption[]): Promise<string[]> {
  const resolved = await Promise.all(options)
  return resolved.flat(Infinity as 1).map((plugin) => (plugin as Plugin).name)
}

describe('发布产物', () => {
  beforeAll(() => {
    const cache = path.join(PKG_ROOT, 'node_modules/.cache')
    mkdirSync(cache, { recursive: true })
    const directory = mkdtempSync(path.join(cache, 'package-test-'))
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

  it('exports 指向构建产物和类型声明，且文件都在包里', () => {
    const root = path.join(unpacked.directory, 'package')
    const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      exports: Record<string, Record<string, string>>
    }
    expect(packageJson.exports).toEqual({
      '.': { types: './dist/index.d.mts', default: './dist/index.mjs' },
      './vitest': { types: './dist/vitest.d.mts', default: './dist/vitest.mjs' },
      './client': { types: './client.d.ts' },
    })
    for (const entry of Object.values(packageJson.exports)) {
      for (const file of Object.values(entry)) expect(existsSync(path.join(root, file))).toBe(true)
    }
  })

  it('产物能直接 import，结果与源码一致', async () => {
    const distribution = path.join(unpacked.directory, 'package/dist')
    const built = (await import(
      pathToFileURL(path.join(distribution, 'index.mjs')).href
    )) as typeof source
    const builtVitest = (await import(
      pathToFileURL(path.join(distribution, 'vitest.mjs')).href
    )) as typeof sourceVitest
    const options = { legacy: true, compression: true, analyze: true }
    expect(await names(built.conventions(options))).toEqual(
      await names(source.conventions(options)),
    )
    expect(builtVitest.testing().name).toBe(sourceVitest.testing().name)
  })

  // `test` 字段是 vitest/config 对 Vite UserConfig 的类型扩充。testing() 的签名里用不到 vitest 的类型，
  // 打包类型声明时相关的 import 会被摇掉，要靠 testing 实现里的 `/// <reference … preserve="true" />` 留在产物里
  describe('类型：vite.config.ts 里的 test 字段', () => {
    /** 把解压出来的包当成使用方装的依赖，对一份 vite.config.ts 跑 tsc，返回报错（通过时为空） */
    function typecheck(name: string, source: string): string {
      const consumer = path.join(unpacked.directory, name)
      mkdirSync(path.join(consumer, 'node_modules/@ruleo'), { recursive: true })
      // 链接后 tsc 按真实路径解析产物里的 import，vite / vitest 沿目录向上在本包的 node_modules 里找到
      symlinkSync(
        path.join(unpacked.directory, 'package'),
        path.join(consumer, 'node_modules/@ruleo/vite-config'),
      )
      // 自己的 package.json：没有它时 tsc 往上找到本包的 package.json，把 `@ruleo/vite-config` 当成包引用自己，解析到 src/
      writeFileSync(path.join(consumer, 'package.json'), '{ "name": "consumer", "type": "module" }')
      writeFileSync(path.join(consumer, 'vite.config.ts'), source)
      writeFileSync(
        path.join(consumer, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            strict: true,
            noEmit: true,
            module: 'preserve',
            moduleResolution: 'bundler',
            skipLibCheck: true,
            // 不自动带上任何 @types：扩充只能来自 vite.config.ts 引入的模块
            types: [],
          },
          files: ['vite.config.ts'],
        }),
      )
      try {
        execFileSync(path.join(PKG_ROOT, 'node_modules/.bin/tsc'), ['-p', consumer], {
          stdio: 'pipe',
        })
        return ''
      } catch (error) {
        return String((error as { stdout: Buffer }).stdout)
      }
    }

    it('引入 testing 就能写 test 字段，不需要手写三斜线指令', () => {
      const errors = typecheck(
        'consumer',
        [
          "import { defineConfig } from 'vite'",
          "import { testing } from '@ruleo/vite-config/vitest'",
          '',
          "export default defineConfig({ plugins: [testing()], test: { environment: 'node' } })",
          '',
        ].join('\n'),
      )
      expect(errors).toBe('')
    })

    it('对照：没引入 testing 时 test 字段报错（说明上面的检查确实依赖产物带来的扩充）', () => {
      const errors = typecheck(
        'consumer-without-testing',
        [
          "import { defineConfig } from 'vite'",
          '',
          "export default defineConfig({ test: { environment: 'node' } })",
          '',
        ].join('\n'),
      )
      expect(errors).toContain('TS2769')
      expect(errors).toContain("'test' does not exist")
    })
  }, 60_000)
})
