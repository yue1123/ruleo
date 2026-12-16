/**
 * workspace.affected()：这次改动影响到哪些包。规则用假的文件列表直接测，
 * 「改动了哪些文件」在临时的 git 仓库里真实提交、改文件来测。
 */

import path from 'node:path'
import { it, vi, expect, describe } from 'vitest'
import { rmSync, mkdirSync, writeFileSync } from 'node:fs'

import type { WorkspacePackage } from '../src/index.ts'

import { CliError } from '../src/core/errors.ts'
import { affectedBy } from '../src/core/services/affected.ts'
import { git, project, commitAll, failureOf } from './helpers.ts'
import { createWorkspace } from '../src/core/services/workspace.ts'

function fakePackage(
  name: string,
  directory: string,
  dependencies: string[] = [],
): WorkspacePackage {
  return {
    name,
    dir: directory,
    path: `/repo/${directory}`,
    manifest: {},
    scripts: {},
    scriptInfo: {},
    dependencies,
    framework: undefined,
  }
}

/** root ← (tool)；app → ui → tokens；docs 谁也不依赖 */
const PACKAGES = [
  fakePackage('root', '.', ['tool']),
  fakePackage('app', 'apps/app', ['ui']),
  fakePackage('docs', 'docs'),
  fakePackage('tokens', 'packages/tokens'),
  fakePackage('tool', 'packages/tool'),
  fakePackage('ui', 'packages/ui', ['tokens']),
]

describe('affectedBy：改动的文件 → 影响到的包', () => {
  const names = (files: string[]) => {
    const { all, packages } = affectedBy(PACKAGES, files)
    return { all, packages: packages.map((item) => item.name) }
  }

  it.each([
    ['什么都没改', [], []],
    ['只影响自己', ['docs/guide/index.md'], ['docs']],
    ['依赖它的包也算，一层一层往外', ['packages/tokens/src/color.ts'], ['app', 'tokens', 'ui']],
    ['中间的包：只算它和依赖它的', ['packages/ui/src/button.ts'], ['app', 'ui']],
    ['根目录依赖的包改了，根目录也算', ['packages/tool/src/index.ts'], ['root', 'tool']],
    ['几个包同时改', ['docs/a.md', 'apps/app/src/main.ts'], ['app', 'docs']],
    ['根目录的文档不算', ['README.md', 'CLAUDE.md', '.claude/skills/x/SKILL.md'], []],
    ['目录名只是前缀相同的不算进那个包', ['packages/ui-kit/readme.md'], []],
  ])('%s', (_, files, expected) => {
    expect(names(files)).toEqual({ all: false, packages: expected })
  })

  it.each([
    ['lockfile', 'pnpm-lock.yaml'],
    ['turbo 的配置', 'turbo.json'],
    ['根目录的工具配置', '.oxlintrc.json'],
    ['根目录的 package.json', 'package.json'],
    ['根目录下不属于任何包的目录', 'scripts/release.ts'],
    ['整个包被删掉后留下的路径', 'packages/removed/src/index.ts'],
  ])('不属于任何子包的文件改了，所有包都算：%s', (_, file) => {
    expect(names(['docs/a.md', file])).toEqual({
      all: true,
      packages: ['root', 'app', 'docs', 'tokens', 'tool', 'ui'],
    })
  })

  it('不是 monorepo：只有根目录这一个包，改了代码就算它，只改文档不算', () => {
    const single = [fakePackage('app', '.')]
    expect(affectedBy(single, ['src/main.ts'])).toEqual({ all: true, packages: single })
    expect(affectedBy(single, ['README.md'])).toEqual({ all: false, packages: [] })
  })
})

/** 一个提交过的 monorepo：a 依赖 b，c 独立 */
function repository(): string {
  const root = project({
    'package.json': JSON.stringify({ name: 'root', private: true }),
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'README.md': '# 说明\n',
    'packages/a/package.json': JSON.stringify({ name: 'a', dependencies: { b: 'workspace:*' } }),
    'packages/a/src/index.ts': 'export const a = 1\n',
    'packages/b/package.json': JSON.stringify({ name: 'b' }),
    'packages/b/src/index.ts': 'export const b = 1\n',
    'packages/b/src/old.ts': 'export const old = 1\n',
    'packages/c/package.json': JSON.stringify({ name: 'c' }),
    'packages/c/src/index.ts': 'export const c = 1\n',
  })
  commitAll(root)
  return root
}

function write(root: string, file: string, content: string): void {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  writeFileSync(path.join(root, file), content)
}

async function affected(root: string): Promise<{ files: string[]; packages: string[] }> {
  const { files, packages } = await createWorkspace(root).affected()
  return { files, packages: packages.map((item) => item.name) }
}

describe('affected：在 git 仓库里算这次改动', () => {
  it('刚提交完、什么都没改：没有改动', async () => {
    expect(await affected(repository())).toEqual({ files: [], packages: [] })
  })

  it('未提交的改动：暂存的、没暂存的、未跟踪的文件、删除的文件都算', async () => {
    const root = repository()
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    git(root, 'add', 'packages/c/src/index.ts')
    write(root, 'packages/a/src/index.ts', 'export const a = 2\n')
    write(root, 'packages/a/src/new.ts', 'export const fresh = 1\n')
    rmSync(path.join(root, 'packages/b/src/old.ts'))
    expect(await affected(root)).toEqual({
      files: [
        'packages/a/src/index.ts',
        'packages/a/src/new.ts',
        'packages/b/src/old.ts',
        'packages/c/src/index.ts',
      ],
      packages: ['a', 'b', 'c'],
    })
  })

  it('分支上已经提交的改动也算：相对的是从 main 分叉的地方', async () => {
    const root = repository()
    git(root, 'checkout', '--quiet', '-b', 'feature')
    write(root, 'packages/b/src/index.ts', 'export const b = 2\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'feat: b')
    // 提交之后工作区是干净的，但这次改动还在范围里；依赖 b 的 a 也算
    expect(await affected(root)).toEqual({
      files: ['packages/b/src/index.ts'],
      packages: ['a', 'b'],
    })
  })

  it('main 之后又有了新提交：只算自己分支上的，不算 main 上别人的', async () => {
    const root = repository()
    git(root, 'checkout', '--quiet', '-b', 'feature')
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'feat: c')
    git(root, 'checkout', '--quiet', 'main')
    write(root, 'packages/b/src/index.ts', 'export const b = 2\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'feat: b on main')
    git(root, 'checkout', '--quiet', 'feature')
    expect(await affected(root)).toEqual({ files: ['packages/c/src/index.ts'], packages: ['c'] })
  })

  it('有远端时用远端的默认分支（origin/HEAD），哪怕它不叫 main', async () => {
    const root = repository()
    git(root, 'branch', '--quiet', '--move', 'main', 'trunk')
    git(root, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD')
    git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk')
    git(root, 'checkout', '--quiet', '-b', 'feature')
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'feat: c')
    expect(await affected(root)).toEqual({ files: ['packages/c/src/index.ts'], packages: ['c'] })
  })

  it('根目录的文件改了算所有包，只改根目录的文档不算', async () => {
    const root = repository()
    write(root, 'README.md', '# 改了\n')
    expect(await affected(root)).toEqual({ files: ['README.md'], packages: [] })
    write(root, 'pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n# 改了\n")
    const everything = await createWorkspace(root).affected()
    expect(everything.all).toBe(true)
    expect(everything.packages.map((item) => item.name)).toEqual(['root', 'a', 'b', 'c'])
  })

  it('嵌套的 worktree、别的 git 仓库不算改动；在子包里的照常算那个包', async () => {
    const root = repository()
    git(root, 'worktree', 'add', '--quiet', '.claude/worktrees/other', '-b', 'other')
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    expect(await affected(root)).toEqual({ files: ['packages/c/src/index.ts'], packages: ['c'] })
    expect(await affected(path.join(root, '.claude/worktrees/other'))).toEqual({
      files: [],
      packages: [],
    })

    write(root, 'packages/b/vendor/index.ts', 'export {}\n')
    git(path.join(root, 'packages/b/vendor'), 'init', '--quiet')
    expect(await affected(root)).toEqual({
      files: ['packages/b/vendor/', 'packages/c/src/index.ts'],
      packages: ['a', 'b', 'c'],
    })
  })

  it('origin/HEAD 指向已经删掉的分支（远端的主分支改过名）：接着找 main', async () => {
    const root = repository()
    git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master')
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    expect(await affected(root)).toEqual({ files: ['packages/c/src/index.ts'], packages: ['c'] })
  })

  it('一次运行只算一次，几条子命令共用同一份结果', async () => {
    const workspace = createWorkspace(repository())
    expect(await workspace.affected()).toBe(await workspace.affected())
  })

  it('仓库只是 git 仓库里的一个子目录：只算这个目录里的改动，路径相对它', async () => {
    const outer = project({
      'other/file.ts': 'export {}\n',
      'repo/package.json': JSON.stringify({ name: 'root' }),
      'repo/pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'repo/packages/a/package.json': JSON.stringify({ name: 'a' }),
      'repo/packages/a/index.ts': 'export {}\n',
    })
    commitAll(outer)
    write(outer, 'other/file.ts', 'export const x = 1\n')
    write(outer, 'repo/packages/a/index.ts', 'export const a = 1\n')
    expect(await affected(path.join(outer, 'repo'))).toEqual({
      files: ['packages/a/index.ts'],
      packages: ['a'],
    })
  })
})

describe('affected：算不出来时报错，第一行是改法', () => {
  it('不是 git 仓库', async () => {
    const root = project({ 'package.json': JSON.stringify({ name: 'root' }) })
    const error = await failureOf(createWorkspace(root).affected())
    expect(error).toBeInstanceOf(CliError)
    expect(error).toMatchObject({ code: 'AFFECTED_NOT_GIT', kind: 'usage' })
    expect((error as CliError).message).toContain('在有提交的 git 仓库里才能算出这次改动了什么')
  })

  const messageOf = async (root: string): Promise<string> => {
    const error = await failureOf(createWorkspace(root).affected())
    expect(error).toMatchObject({ code: 'AFFECTED_NO_BASE', kind: 'usage' })
    return (error as CliError).message
  }

  it('git 不让访问这个仓库（dubious ownership）：带上 git 自己的报错，里面有改法', async () => {
    const root = repository()
    vi.stubEnv('GIT_TEST_ASSUME_DIFFERENT_OWNER', '1')
    try {
      const error = await failureOf(createWorkspace(root).affected())
      expect(error).toMatchObject({ code: 'AFFECTED_NOT_GIT' })
      expect((error as CliError).message).toContain('safe.directory')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('找不到主分支，也没有远端：说明本地的主分支要叫什么', async () => {
    const root = repository()
    git(root, 'branch', '--quiet', '--move', 'main', 'develop')
    expect(await messageOf(root)).toMatch(
      /^把主分支改名为 main（git branch -m <现在的名字> main）/u,
    )
  })

  it('找不到主分支（CI 里只拉了当前分支的浅克隆）：给出的命令照着敲能用', async () => {
    const origin = repository()
    git(origin, 'checkout', '--quiet', '-b', 'feature')
    write(origin, 'packages/c/src/index.ts', 'export const c = 2\n')
    git(origin, 'commit', '--quiet', '--all', '--message', 'feat: c')
    git(origin, 'checkout', '--quiet', 'main')
    const root = path.join(project({}), 'clone')
    git(origin, 'clone', '--quiet', '--depth=1', '--branch=feature', `file://${origin}`, root)

    const message = await messageOf(root)
    const commands = /^运行 (?<fetch>git fetch .+?) && (?<head>git remote set-head .+?) 取回/u.exec(
      message,
    )?.groups
    for (const command of [commands?.fetch, commands?.head]) {
      git(root, ...(command ?? '').split(' ').slice(1))
    }
    expect(await affected(root)).toEqual({ files: ['packages/c/src/index.ts'], packages: ['c'] })
  })

  it('和主分支没有共同的提交：浅克隆时取回历史，完整的仓库里不这么说（git 会拒绝）', async () => {
    const root = repository()
    git(root, 'checkout', '--quiet', '--orphan', 'pages')
    git(root, 'commit', '--quiet', '--message', 'pages')
    const message = await messageOf(root)
    expect(message).toMatch(/^改成检查全部/u)
    expect(message).not.toContain('--unshallow')

    const shallow = path.join(project({}), 'clone')
    git(root, 'checkout', '--quiet', 'main')
    git(root, 'checkout', '--quiet', '-b', 'feature')
    write(root, 'packages/c/src/index.ts', 'export const c = 2\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'feat: c')
    git(root, 'clone', '--quiet', '--depth=1', '--no-single-branch', `file://${root}`, shallow)
    git(shallow, 'remote', 'set-head', 'origin', 'main')
    expect(await messageOf(shallow)).toMatch(/^运行 git fetch --unshallow 取回完整的历史/u)
    git(shallow, 'fetch', '--quiet', '--unshallow')
    expect(await affected(shallow)).toMatchObject({ packages: ['c'] })
  })
})
