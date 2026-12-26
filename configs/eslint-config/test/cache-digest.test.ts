/**
 * ESLint 缓存看不到的两种变化（见 src/cache-digest.ts）：
 * - 规则读到的其他文件变了，被检查的文件没变
 * - 规则的实现变了（判断逻辑、报错文字），配置没变
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { tmpdir } from 'node:os'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'

import type { Config } from '../src/index.ts'

import { PKG_ROOT } from './full-config.ts'
import { defineConfig } from '../src/index.ts'
import { sourceDigest, PACKAGE_DIGEST, componentsDigest } from '../src/cache-digest.ts'

const PARENT_PAGE = [
  '<script setup lang="ts"></script>',
  '',
  '<template>',
  '  <h1>用户</h1>',
  '</template>',
  '',
].join('\n')

describe('ESLint 缓存', () => {
  let directory: string
  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'eslint-config-cache-'))
  })
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  const write = (file: string, content: string): void => {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
    writeFileSync(path.join(directory, file), content)
  }

  /** 像命令行一样每次重新加载配置、开着缓存检查，返回 router-view-in-parent-route 的报错数 */
  async function lintParentPage(): Promise<number> {
    const eslint = new ESLint({
      cwd: directory,
      overrideConfigFile: true,
      overrideConfig: defineConfig({ tsconfigRootDir: directory, vue: true, oxlint: false }),
      cache: true,
      cacheLocation: path.join(directory, '.eslintcache'),
      cacheStrategy: 'content',
    })
    const [result] = await eslint.lintFiles(['src/pages/users.vue'])
    const messages = result?.messages ?? []
    return messages.filter((m) => m.ruleId === 'ruleo/router-view-in-parent-route').length
  }

  it('新建子页面后，没改动的父路由也重新检查', async () => {
    write('src/pages/users.vue', PARENT_PAGE)
    expect(await lintParentPage()).toBe(0)

    // users.vue 没变，多了 users/ 下的子页面：它成了父路由，缺 <RouterView>
    write('src/pages/users/[id].vue', PARENT_PAGE)
    expect(await lintParentPage()).toBe(1)
  })

  it('组件目录里增删文件后，配置跟着变；组件以外的文件不影响', () => {
    write('src/components/UserCard/index.vue', '')
    write('src/pages/users/components/UserTable/index.vue', '')
    const before = componentsDigest(directory)

    write('src/components/UserCard/index.vue', '<template><p /></template>')
    write('src/main.ts', '')
    expect(componentsDigest(directory)).toBe(before)

    rmSync(path.join(directory, 'src/pages/users/components/UserTable/index.vue'))
    expect(componentsDigest(directory)).not.toBe(before)
  })

  it('Tailwind 入口引入的文件变了，配置跟着变', () => {
    write('src/style.css', "@import 'tailwindcss';\n@import './generated/images.css';\n")
    write('src/generated/images.css', '@utility bg-i18n-banner { color: red; }\n')
    const settings = (): Config['settings'] =>
      defineConfig({
        tsconfigRootDir: directory,
        tailwind: { entryPoint: 'src/style.css' },
        oxlint: false,
      }).find((config) => config.name === 'ruleo/tailwind')?.settings
    const before = settings()

    expect(settings()).toEqual(before)
    write('src/generated/images.css', '@utility bg-i18n-logo { color: red; }\n')
    expect(settings()).not.toEqual(before)
  })

  /** 开着缓存检查 src/sample.js，规则来自一个临时插件：`version` 是插件的版本号，`message` 是规则这一版的报错 */
  async function lintWithPlugin(version: string, message: string): Promise<string[]> {
    const eslint = new ESLint({
      cwd: directory,
      overrideConfigFile: true,
      overrideConfig: [
        {
          plugins: {
            sample: {
              meta: { name: 'sample', version },
              rules: {
                report: {
                  create: (context) => ({ Program: (node) => context.report({ node, message }) }),
                },
              },
            },
          },
          rules: { 'sample/report': 'error' },
        },
      ],
      cache: true,
      cacheLocation: path.join(directory, '.eslintcache'),
      cacheStrategy: 'content',
    })
    const [result] = await eslint.lintFiles(['src/sample.js'])
    return (result?.messages ?? []).map((m) => m.message)
  }

  // 本包靠这一点让缓存失效：ESLint 升级后不再把 meta.version 算进缓存的 hash 时，这里会失败
  it('ESLint 把插件的 meta.version 算进缓存：只改规则的实现给旧结果，版本号跟着变才重新检查', async () => {
    write('src/sample.js', 'export const one = 1\n')
    expect(await lintWithPlugin('1', '第一版')).toEqual(['第一版'])
    expect(await lintWithPlugin('1', '第二版')).toEqual(['第一版'])
    expect(await lintWithPlugin('2', '第二版')).toEqual(['第二版'])
  })

  it('代码的摘要跟着文件内容变，类型声明不算', () => {
    write('rules/sample.ts', 'export const one = 1\n')
    write('generated/types.d.ts', 'export type One = 1\n')
    const before = sourceDigest(directory)

    write('generated/types.d.ts', 'export type One = 2\n')
    expect(sourceDigest(directory)).toBe(before)
    write('rules/sample.ts', 'export const one = 2\n')
    expect(sourceDigest(directory)).not.toBe(before)
  })

  it('本包的插件和 processor 都拿本包代码的摘要当版本号', () => {
    expect(PACKAGE_DIGEST).toBe(sourceDigest(path.join(PKG_ROOT, 'src')))

    write('src/style.css', "@import 'tailwindcss';\n")
    const configs = defineConfig({
      tsconfigRootDir: directory,
      vue: true,
      tailwind: { entryPoint: 'src/style.css' },
      oxlint: path.join(PKG_ROOT, 'oxlintrc.json'),
    })
    const versions = configs.flatMap((config) => [
      ...Object.entries(config.plugins ?? {})
        .filter(([namespace]) => ['ruleo', 'better-tailwindcss'].includes(namespace))
        .map(([namespace, plugin]) => [namespace, plugin.meta?.version]),
      ...(typeof config.processor === 'object' && config.name?.startsWith('ruleo/oxlint/')
        ? [[config.name, config.processor.meta?.version]]
        : []),
    ])
    expect(new Set(versions.map(([name]) => name))).toEqual(
      new Set([
        'ruleo',
        'better-tailwindcss',
        'ruleo/oxlint/directives',
        'ruleo/oxlint/directives-vue',
      ]),
    )
    for (const [name, version] of versions) {
      expect(
        version,
        `${name} 的 meta.version 用 PACKAGE_DIGEST（src/cache-digest.ts），否则只改它的实现时 ESLint 缓存继续给旧结果`,
      ).toBe(PACKAGE_DIGEST)
    }
  })
})
