/**
 * 要读其他文件的规则和 ESLint 缓存：那些文件变了，被检查的文件没变，缓存也要失效（见 src/cache-digest.ts）。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { tmpdir } from 'node:os'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'

import type { Config } from '../src/index.ts'

import { defineConfig } from '../src/index.ts'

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
})
