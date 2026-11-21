/**
 * 从仓库根目录运行 ESLint（提交时的 Git hooks 就是这样跑的）时，Tailwind 规则仍然生效。
 *
 * better-tailwindcss 默认从 ESLint 的运行目录找 tailwindcss，pnpm 只把它装在项目自己的 node_modules 里，
 * 根目录找不到时所有规则只打一条警告就关掉了。src/frameworks/tailwind.ts 传了 `cwd` 解决这个问题。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { existsSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { defineConfig } from '../src/index.ts'
import { FIXTURES_DIR, TAILWIND_ENTRY } from './helpers.ts'

const REPO_ROOT = path.resolve(FIXTURES_DIR, '../../../..')

describe('从找不到 tailwindcss 的目录运行 ESLint', () => {
  // 不用 require.resolve 判断：pnpm 运行脚本时设置的 NODE_PATH 让它在哪都能找到，插件自己的解析不看 NODE_PATH
  it('仓库根目录的 node_modules 里确实没有 tailwindcss（否则这个测试测不到问题）', () => {
    expect(existsSync(path.join(REPO_ROOT, 'node_modules/tailwindcss'))).toBe(false)
  })

  it('Tailwind 规则照常报错', async () => {
    const eslint = new ESLint({
      cwd: REPO_ROOT,
      overrideConfigFile: true,
      overrideConfig: defineConfig({
        tsconfigRootDir: FIXTURES_DIR,
        react: true,
        oxlint: false,
        tailwind: { entryPoint: TAILWIND_ENTRY },
      }),
      ignore: false,
    })
    const [result] = await eslint.lintFiles([path.join(FIXTURES_DIR, 'tailwind/hit-area.tsx')])
    const rules = new Set(result?.messages.map((message) => message.ruleId))
    expect(rules).toContain('better-tailwindcss/no-unknown-classes')
    expect(rules).toContain('better-tailwindcss/no-deprecated-classes')
  })
})
