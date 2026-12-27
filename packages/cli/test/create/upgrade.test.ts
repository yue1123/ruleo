/** 端到端：真实创建一个项目，改模板仓库、改项目，再运行 `ruleo upgrade-template` */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { rmSync, existsSync, symlinkSync, readFileSync } from 'node:fs'

import type { FileContent } from '../helpers.ts'

import { runCli } from '../../src/testing.ts'
import { git, dataOf, runBin, commitAll, write as writeFile } from '../helpers.ts'
import { BASIC_REPO, templateOf, emptyDirectory, templateRepository } from './helpers.ts'

interface Setup {
  source: string
  directory: string
  /** 创建时的模板提交 */
  commit: string
}

const TEN_LINES = Array.from({ length: 10 }, (_, index) => `line${String(index)}\n`).join('')

/** 写几个文件；对象写成 JSON */
function write(directory: string, files: Record<string, FileContent>): void {
  for (const [file, content] of Object.entries(files)) {
    const text =
      typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`
    writeFile(directory, file, text)
  }
}

/** 建模板仓库，用它的 main 创建项目并提交 */
async function created(extra: Record<string, FileContent> = {}): Promise<Setup> {
  const source = templateRepository({ ...BASIC_REPO, ...extra }, true)
  const cwd = emptyDirectory()
  const argv = ['create', 'app', '-t', 'app', '--source', source, '--ref', 'main']
  const { exitCode, stderr } = await runCli(argv, { cwd })
  expect(exitCode, stderr).toBe(0)
  const directory = path.join(cwd, 'app')
  commitAll(directory)
  return { source, directory, commit: git(source, 'rev-parse', 'HEAD').trim() }
}

function upgrade({ source, directory }: Setup, ...argv: string[]) {
  return runCli(['upgrade-template', '--source', source, ...argv], { cwd: directory })
}

function text(directory: string, file: string): string {
  return readFileSync(path.join(directory, file), 'utf8')
}

function packageOf(directory: string): Record<string, Record<string, unknown>> {
  return JSON.parse(text(directory, 'package.json')) as Record<string, Record<string, unknown>>
}

describe('ruleo upgrade-template', () => {
  it('模板改的合并进来，项目自己改的留着，记下新的提交；再运行一次就是最新', async () => {
    const setup = await created({
      'layers/base/shared.txt': TEN_LINES,
      'layers/base/old.txt': 'old\n',
    })
    const { source, directory } = setup
    write(source, {
      'layers/base/shared.txt': TEN_LINES.replace('line0', '模板改的'),
      'layers/base/new/file.txt': 'new\n',
      'layers/lint/package.json': {
        scripts: { lint: 'eslint . --max-warnings 0' },
        devDependencies: { eslint: '^11.0.0' },
      },
    })
    rmSync(path.join(source, 'layers/base/old.txt'))
    commitAll(source)
    write(directory, {
      'shared.txt': TEN_LINES.replace('line9', '项目改的'),
      'own.txt': '项目自己的\n',
      'package.json': {
        ...packageOf(directory),
        dependencies: { vue: '^3.6.0', 'aaa-lib': '^1.0.0' },
      },
    })
    commitAll(directory)

    const { exitCode, stdout, stderr } = await upgrade(setup)
    expect(stderr).toBe('')
    expect(exitCode).toBe(0)
    expect(text(directory, 'shared.txt')).toBe(
      TEN_LINES.replace('line0', '模板改的').replace('line9', '项目改的'),
    )
    expect(text(directory, 'new/file.txt')).toBe('new\n')
    expect(existsSync(path.join(directory, 'old.txt'))).toBe(false)
    expect(text(directory, 'own.txt')).toBe('项目自己的\n')
    const upgraded = packageOf(directory)
    expect(upgraded.name).toBe('app')
    expect(upgraded.scripts?.lint).toBe('eslint . --max-warnings 0')
    expect(upgraded.devDependencies?.eslint).toBe('^11.0.0')
    expect(upgraded.dependencies).toEqual({ 'aaa-lib': '^1.0.0', vue: '^3.6.0' })
    expect(await templateOf(directory)).toEqual({
      name: 'app',
      source,
      ref: 'main',
      commit: git(source, 'rev-parse', 'HEAD').trim(),
    })
    expect(stdout).toContain('改了 5 个文件')
    expect(stdout).toContain('    pnpm install\n    pnpm ruleo check')

    commitAll(directory)
    // 起进程：同一个进程里 ruleo.config.ts 只加载一次，读到的还是旧的提交
    const again = runBin(directory, ['upgrade-template'])
    expect(again.stdout).toContain('已经是最新的模板了')
    expect(git(directory, 'status', '--porcelain')).toBe('')
  })

  it('两边改了同一处：文本写冲突标记，package.json 留着项目的值，都报出来，退出码 1', async () => {
    const setup = await created({ 'layers/base/shared.txt': 'one\n' })
    const { source, directory } = setup
    write(source, {
      'layers/base/shared.txt': '模板\n',
      'templates/app/package.json': { scripts: { dev: 'vite --host' } },
    })
    commitAll(source)
    const current = packageOf(directory)
    write(directory, {
      'shared.txt': '项目\n',
      'package.json': { ...current, scripts: { ...current.scripts, dev: 'vite --port 1' } },
    })
    commitAll(directory)

    const { exitCode, stdout } = await upgrade(setup)
    expect(exitCode).toBe(1)
    expect(text(directory, 'shared.txt')).toBe(
      '<<<<<<< 项目\n项目\n=======\n模板\n>>>>>>> 新的模板\n',
    )
    expect(packageOf(directory).scripts?.dev).toBe('vite --port 1')
    // 模板去掉了 dependencies，项目没改过它：跟着去掉
    expect(packageOf(directory).dependencies).toBeUndefined()
    expect(stdout).toContain('scripts.dev：留着项目的 "vite --port 1"，模板改成了 "vite --host"')
    expect(stdout).toContain('已经写上冲突标记')
  })

  it('以项目为准：删掉的不加回来；同名的新文件、模板删了而项目改过的都不动', async () => {
    const setup = await created({ 'layers/base/a.txt': 'a\n', 'layers/base/b.txt': 'b\n' })
    const { source, directory } = setup
    write(source, { 'layers/base/a.txt': 'a2\n', 'layers/base/c.txt': '模板的 c\n' })
    rmSync(path.join(source, 'layers/base/b.txt'))
    commitAll(source)
    rmSync(path.join(directory, 'a.txt'))
    write(directory, { 'b.txt': '改过\n', 'c.txt': '项目的 c\n' })
    commitAll(directory)

    const { exitCode, stdout } = await upgrade(setup, '--json')
    expect(exitCode).toBe(1)
    expect(existsSync(path.join(directory, 'a.txt'))).toBe(false)
    expect(text(directory, 'b.txt')).toBe('改过\n')
    expect(text(directory, 'c.txt')).toBe('项目的 c\n')
    expect(dataOf(stdout)).toMatchObject({
      template: 'app',
      from: setup.commit,
      files: [
        { path: 'b.txt', action: 'keep' },
        { path: 'c.txt', action: 'keep' },
        { path: 'ruleo.config.ts', action: 'update', conflicts: [] },
      ],
    })
  })

  it('工具生成的文件对不上时不写冲突标记；路径上有符号链接时不写到它指的地方', async () => {
    const setup = await created({
      'layers/base/types.d.ts': '// Generated by tool\na\n',
      'layers/base/linked/x.txt': 'x\n',
    })
    const { source, directory } = setup
    write(source, {
      'layers/base/types.d.ts': '// Generated by tool\nb\n',
      'layers/base/linked/x.txt': 'x2\n',
    })
    commitAll(source)
    const outside = emptyDirectory()
    write(outside, { 'x.txt': 'x\n' })
    rmSync(path.join(directory, 'linked'), { recursive: true })
    symlinkSync(outside, path.join(directory, 'linked'))
    write(directory, { 'types.d.ts': '// Generated by tool\nc\n' })
    commitAll(directory)

    const { exitCode, stdout } = await upgrade(setup)
    expect(exitCode).toBe(1)
    expect(text(directory, 'types.d.ts')).toBe('// Generated by tool\nc\n')
    expect(stdout).toContain('重新生成一次')
    expect(text(outside, 'x.txt')).toBe('x\n')
  })

  describe('起始代码（templates.json 的 starters）', () => {
    const MANIFEST = {
      schemaVersion: 1,
      templates: {
        app: { description: '测试应用', layers: ['base', 'lint'], starters: ['src/pages'] },
      },
    }

    /** 模板改首页、加一个首页用到的组件，再改一个不是起始代码的文件 */
    async function released(): Promise<Setup> {
      const setup = await created({
        'templates/app/src/pages/index.vue': '首页\n',
        'templates/app/src/pages/about.vue': '关于\n',
      })
      write(setup.source, {
        // 创建项目时还没有写 starters：按新的清单算
        'templates.json': MANIFEST,
        'templates/app/src/pages/index.vue': '新首页\n',
        'templates/app/src/pages/components/Hero.vue': '组件\n',
        'layers/base/.gitignore': 'node_modules\ndist\n',
      })
      commitAll(setup.source)
      return setup
    }

    it('动过其中一个：整组都不更新，也不算冲突；列出模板改了哪几个，别的照常更新', async () => {
      const setup = await released()
      const { directory } = setup
      write(directory, { 'src/pages/about.vue': '改过\n' })
      commitAll(directory)
      const { exitCode, stdout } = await upgrade(setup)
      expect(exitCode).toBe(0)
      expect(text(directory, 'src/pages/index.vue')).toBe('首页\n')
      expect(existsSync(path.join(directory, 'src/pages/components/Hero.vue'))).toBe(false)
      expect(text(directory, '.gitignore')).toBe('node_modules\ndist\n')
      expect(stdout).toContain(
        '没有更新。模板改了这 2 个，要不要跟由你决定\n    src/pages/components/Hero.vue\n    src/pages/index.vue\n',
      )
      expect(stdout).toContain(`在模板仓库里运行 git diff ${setup.commit.slice(0, 7)} `)
    })

    it('删掉了也算动过；加了自己的页面不算', async () => {
      const setup = await released()
      rmSync(path.join(setup.directory, 'src/pages/about.vue'))
      commitAll(setup.directory)
      const { stdout } = await upgrade(setup, '--json')
      expect(dataOf(stdout)).toMatchObject({
        held: ['src/pages/components/Hero.vue', 'src/pages/index.vue'],
      })
    })

    it('一个都没动过：照常更新', async () => {
      const setup = await released()
      write(setup.directory, { 'src/pages/own.vue': '自己的\n' })
      commitAll(setup.directory)
      const { exitCode, stdout } = await upgrade(setup, '--json')
      expect(exitCode).toBe(0)
      expect(dataOf(stdout)).toMatchObject({ held: [] })
      expect(text(setup.directory, 'src/pages/index.vue')).toBe('新首页\n')
      expect(text(setup.directory, 'src/pages/components/Hero.vue')).toBe('组件\n')
    })
  })

  it('--patch：不写文件，补丁能用 git apply 应用，结果和直接升级一样', async () => {
    const setup = await created({ 'layers/base/old.txt': 'old\n' })
    const { source, directory } = setup
    write(source, {
      'layers/base/.gitignore': 'node_modules\ndist\n',
      'layers/base/新.txt': 'new\n',
    })
    rmSync(path.join(source, 'layers/base/old.txt'))
    commitAll(source)
    // 只看改法，不要求工作区干净
    write(directory, { 'own.txt': 'own\n' })

    const { exitCode, stdout } = await upgrade(setup, '--patch')
    expect(exitCode).toBe(0)
    expect(git(directory, 'status', '--porcelain').trim()).toBe('?? own.txt')
    write(directory, { '../upgrade.patch': stdout })
    git(directory, 'apply', '../upgrade.patch')
    expect(text(directory, '.gitignore')).toBe('node_modules\ndist\n')
    expect(text(directory, '新.txt')).toBe('new\n')
    expect(existsSync(path.join(directory, 'old.txt'))).toBe(false)
    expect(await templateOf(directory)).not.toMatchObject({ commit: setup.commit })
  })

  it('--source 只是这一次换个地方拉：记下的地址不变，只更新提交；没写时从记下的地址拉', async () => {
    const setup = await created()
    const { source, directory } = setup
    const mirror = emptyDirectory()
    git(mirror, 'clone', '--quiet', source, '.')
    write(mirror, { 'layers/base/new.txt': 'new\n' })
    commitAll(mirror)
    const commit = git(mirror, 'rev-parse', 'HEAD').trim()

    const { exitCode, stderr } = await upgrade({ ...setup, source: mirror })
    expect(exitCode, stderr).toBe(0)
    expect(text(directory, 'new.txt')).toBe('new\n')
    expect(await templateOf(directory)).toEqual({ name: 'app', source, ref: 'main', commit })
  })

  it('模板的层增减了也对得上：两边各按自己那份清单组合', async () => {
    const setup = await created()
    const { source, directory } = setup
    write(source, {
      'templates.json': {
        schemaVersion: 1,
        templates: { app: { description: '测试应用', layers: ['base', 'extra'] } },
      },
      'layers/extra/extra.txt': 'extra\n',
    })
    commitAll(source)
    const { exitCode, stderr } = await upgrade(setup)
    expect(exitCode, stderr).toBe(0)
    expect(text(directory, 'extra.txt')).toBe('extra\n')
    expect(existsSync(path.join(directory, '.oxlintrc.json'))).toBe(false)
    expect(packageOf(directory).scripts?.lint).toBeUndefined()
  })

  it('没记下仓库地址：不悄悄换成默认的模板仓库', async () => {
    const setup = await created()
    write(setup.directory, {
      'ruleo.config.ts': `export default { template: { name: 'app', commit: '${setup.commit}' } }\n`,
    })
    commitAll(setup.directory)
    // 不用 upgrade()：它总是带上 --source
    const { exitCode, stdout } = await runCli(['upgrade-template', '--json'], {
      cwd: setup.directory,
    })
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: 'CREATE_NO_SOURCE' } })
  })

  it.each([
    ['有还没提交的改动', 'DIRTY', { 'own.txt': 'x\n' }, []],
    ['没记下模板来源', 'NO_PROVENANCE', { 'ruleo.config.ts': 'export default {}\n' }, []],
    [
      '没记下提交',
      'NO_BASE',
      { 'ruleo.config.ts': "export default { template: { name: 'app' } }\n" },
      [],
    ],
    ['提交不存在', 'FETCH_FAILED', undefined, ['--from', '0'.repeat(40)]],
    ['--from 是空的', 'EMPTY_OPTION', undefined, ['--from', '']],
  ])('%s：CREATE_%s，不改文件', async (_, code, files, argv) => {
    const setup = await created()
    if (files !== undefined) write(setup.directory, files)
    const before = git(setup.directory, 'status', '--porcelain')
    const { exitCode, stdout } = await upgrade(setup, '--json', ...argv)
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: `CREATE_${code}` } })
    expect(git(setup.directory, 'status', '--porcelain')).toBe(before)
  })
})
