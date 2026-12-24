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
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 exports。
    // 构建在这里失败、报某个包「not included in deps.onlyBundle」时：它放在了 devDependencies，挪到 dependencies（见 tsdown.config.ts）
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
      './jsdom-form-data': {
        types: './dist/jsdom-form-data.d.mts',
        default: './dist/jsdom-form-data.mjs',
      },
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
    for (const options of [{}, { legacy: true, compression: true, analyze: true }]) {
      expect(await names(built.conventions(options))).toEqual(
        await names(source.conventions(options)),
      )
    }
  })

  // `test` 字段是 vitest/config 对 Vite UserConfig 的类型扩充，由使用方在 vite.config.ts 写三斜线引用带上。
  // 本包的类型声明不能引用 vitest：vitest 是可选 peer，没装它的项目类型检查会找不到 `vitest/config`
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

    it('使用方写了三斜线引用后能写 test 字段', () => {
      const errors = typecheck(
        'consumer',
        [
          '/// <reference types="vitest/config" />',
          "import { defineConfig } from 'vite'",
          "import { conventions } from '@ruleo/vite-config'",
          '',
          "export default defineConfig({ plugins: [conventions()], test: { environment: 'node' } })",
          '',
        ].join('\n'),
      )
      expect(errors).toBe('')
    })

    it('对照：没写三斜线引用时 test 字段报错（主入口不带 Vitest 的类型扩充）', () => {
      const errors = typecheck(
        'consumer-without-reference',
        [
          "import { defineConfig } from 'vite'",
          "import { conventions } from '@ruleo/vite-config'",
          '',
          "export default defineConfig({ plugins: [conventions()], test: { environment: 'node' } })",
          '',
        ].join('\n'),
      )
      expect(errors).toContain('TS2769')
      expect(errors).toContain("'test' does not exist")
    })

    it('产物的类型声明里没有对 vitest 的引用，也没有三斜线指令', () => {
      const distribution = path.join(unpacked.directory, 'package/dist')
      const declarations = readdirSync(distribution).filter((file) => file.endsWith('.d.mts'))
      expect(declarations).toContain('index.d.mts')
      for (const file of declarations) {
        const content = readFileSync(path.join(distribution, file), 'utf8')
        // import / export … from、import()、三斜线指令里出现的 vitest（注释里的说明文字不算）
        expect(
          content,
          `${file} 引用了 vitest：导出的类型里不要用 Vitest 的类型，源码里不要写引用它的三斜线指令（vitest 是可选 peer，没装的项目类型检查会失败）`,
        ).not.toMatch(/(?:from\s*|import\s*\(\s*|types=)["']vitest/)
        // 注释里写出三斜线指令的原文时，打包类型声明会把整段注释提到文件开头
        expect(
          content,
          `${file} 里有三斜线指令：源码的注释里不要写出指令的原文（打包类型声明时整段注释会被提到文件开头），改成「引用 vitest/config 的三斜线指令」这样的说法`,
        ).not.toContain('/// <reference')
      }
    })
  }, 60_000)
})
