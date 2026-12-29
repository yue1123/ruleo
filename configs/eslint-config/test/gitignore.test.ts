/**
 * 默认读取 .gitignore：git 不管的文件，ESLint 也不检查。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { tmpdir } from 'node:os'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'

import { defineConfig } from '../src/index.ts'

describe('默认读取 .gitignore', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'eslint-config-gitignore-'))
    mkdirSync(path.join(root, '.git'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  /** 在临时仓库里写一个文件，上级目录不存在时一起建 */
  function write(file: string, lines: string[]): void {
    const target = path.join(root, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, `${lines.join('\n')}\n`)
  }

  /** eslint.config 放在 `project`（相对仓库根目录）时，仓库里的这个文件会不会被忽略 */
  function isIgnored(file: string, project = '', ignores: string[] = []): Promise<boolean> {
    const cwd = path.join(root, project)
    const eslint = new ESLint({
      cwd,
      overrideConfigFile: true,
      overrideConfig: defineConfig({ tsconfigRootDir: cwd, oxlint: false, ignores }),
    })
    return eslint.isPathIgnored(path.join(root, file))
  }

  describe('读项目的 .gitignore', () => {
    it('写在里面的忽略，其他的照常检查', async () => {
      write('.gitignore', ['# 注释', 'generated', '/reports/'])
      expect(await isIgnored('src/generated/api.ts')).toBe(true)
      expect(await isIgnored('reports/index.ts')).toBe(true)
      expect(await isIgnored('src/reports/index.ts')).toBe(false)
      expect(await isIgnored('src/main.ts')).toBe(false)
    })

    it('用 ! 放行的照常检查', async () => {
      write('.gitignore', ['generated/*', '!generated/keep.ts'])
      expect(await isIgnored('generated/api.ts')).toBe(true)
      expect(await isIgnored('generated/keep.ts')).toBe(false)
    })

    it('用 ! 放行不了本包默认忽略的', async () => {
      write('.gitignore', ['dist', '!packages/a/dist'])
      expect(await isIgnored('packages/a/dist/index.js')).toBe(true)
    })

    it('选项 ignores 里的 ! 能放行 .gitignore 和本包默认忽略的', async () => {
      write('.gitignore', ['generated'])
      expect(await isIgnored('src/generated/api.ts', '', ['!src/generated'])).toBe(false)
      expect(await isIgnored('packages/a/dist/index.js', '', ['!packages/a/dist'])).toBe(false)
    })

    it.each([
      ['没有 .gitignore', undefined],
      ['是空的', []],
      ['只有注释', ['# 注释']],
    ])('%s时照常运行', async (_, lines) => {
      if (lines) write('.gitignore', lines)
      expect(await isIgnored('src/main.ts')).toBe(false)
      expect(await isIgnored('dist/index.js')).toBe(true)
    })
  })

  describe('monorepo 里的子包', () => {
    it('也读仓库根目录的，路径从根目录算起', async () => {
      write('.gitignore', ['generated', '/reports/', '/apps/web/tmp/'])
      expect(await isIgnored('apps/web/src/generated/api.ts', 'apps/web')).toBe(true)
      expect(await isIgnored('apps/web/tmp/a.ts', 'apps/web')).toBe(true)
      expect(await isIgnored('apps/web/reports/index.ts', 'apps/web')).toBe(false)
    })

    it('离得近的 .gitignore 优先', async () => {
      write('.gitignore', ['*.gen.ts'])
      write('apps/web/.gitignore', ['!keep.gen.ts', '/local/'])
      expect(await isIgnored('apps/web/src/api.gen.ts', 'apps/web')).toBe(true)
      expect(await isIgnored('apps/web/src/keep.gen.ts', 'apps/web')).toBe(false)
      expect(await isIgnored('apps/web/local/a.ts', 'apps/web')).toBe(true)
    })
  })

  describe('不读仓库外面的 .gitignore', () => {
    it('在主目录里的 worktree 里运行时，不受主目录的影响', async () => {
      write('.gitignore', ['trees', 'src'])
      write('trees/feature/.git', ['gitdir: ../../.git/worktrees/feature'])
      write('trees/feature/.gitignore', ['generated'])
      expect(await isIgnored('trees/feature/src/main.ts', 'trees/feature')).toBe(false)
      expect(await isIgnored('trees/feature/src/generated/api.ts', 'trees/feature')).toBe(true)
    })

    it('不在 git 仓库里时，只读项目自己的', async () => {
      rmSync(path.join(root, '.git'), { recursive: true })
      write('.gitignore', ['src'])
      write('app/.gitignore', ['generated'])
      expect(await isIgnored('app/src/main.ts', 'app')).toBe(false)
      expect(await isIgnored('app/src/generated/api.ts', 'app')).toBe(true)
    })
  })
})
