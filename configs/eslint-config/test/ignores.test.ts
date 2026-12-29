/**
 * 默认忽略的目录：在仓库根目录运行 `eslint .` 时不该扫进去的。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { it, expect, describe } from 'vitest'

import { FIXTURES_DIR } from './helpers.ts'
import { defineConfig } from '../src/index.ts'

/** 在 cwd 里运行 `eslint .` 时，这个文件会不会被忽略 */
function isIgnored(cwd: string, file: string): Promise<boolean> {
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: defineConfig({ tsconfigRootDir: FIXTURES_DIR, vue: true, oxlint: false }),
  })
  return eslint.isPathIgnored(path.join(cwd, file))
}

const root = path.join(FIXTURES_DIR, 'repo')

describe.each(['.claude/worktrees', '.worktrees'])('放在 %s/ 里的 worktree', (directory) => {
  it('在主目录里运行时忽略：里面是其他分支的整份代码', async () => {
    expect(await isIgnored(root, `${directory}/feature/src/App.vue`)).toBe(true)
  })

  it('在 worktree 里运行时照常检查', async () => {
    expect(await isIgnored(path.join(root, directory, 'feature'), 'src/App.vue')).toBe(false)
  })
})

it.each(['src/App.vue', '.claude/hooks/check.ts', 'src/worktrees/list.ts'])(
  '不是 worktree 的照常检查：%s',
  async (file) => {
    expect(await isIgnored(root, file)).toBe(false)
  },
)
