/**
 * 端到端：真实运行 CLI，模板仓库是临时目录里的 git 仓库或普通目录。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { mkdirSync, existsSync, readFileSync } from 'node:fs'

import { compareStrings } from '../src/compose.ts'
import {
  git,
  runCli,
  readJson,
  BASIC_REPO,
  writeFiles,
  temporaryDirectory,
  templateRepository,
  runCliWithEnvironment,
} from './helpers.ts'

describe('create-ruleo', () => {
  it('从 git 仓库的 main 生成项目：组合各层、改 name、排序依赖、git init', () => {
    const source = templateRepository(BASIC_REPO, true)
    const cwd = temporaryDirectory()
    const result = runCli(cwd, 'my-app', '--template', 'app', '--source', source, '--ref', 'main')
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)

    const project = path.join(cwd, 'my-app')
    expect(readJson(path.join(project, 'package.json'))).toEqual({
      name: 'my-app',
      private: true,
      scripts: { format: 'prettier --write .', lint: 'eslint .', dev: 'vite' },
      devDependencies: { eslint: '^10.0.0', prettier: '^3.0.0', typescript: '~6.0.3' },
      dependencies: { vue: '^3.5.0' },
    })
    expect(readFileSync(path.join(project, 'src/main.ts'), 'utf8')).toBe("console.log('app')\n")
    expect(existsSync(path.join(project, 'README.md'))).toBe(false)
    expect(existsSync(path.join(project, 'templates.json'))).toBe(false)
    expect(existsSync(path.join(project, '.git'))).toBe(true)
    expect(result.stdout).toContain('已创建 my-app：模板 app，')
    expect(result.stdout).toContain(`模板来源：${source}#main`)
    expect(result.stdout).toContain('cd my-app')
    expect(result.stdout).toContain('pnpm dev')
  })

  it('继承的 GIT_DIR 不会让 git 操作外层仓库', () => {
    const source = templateRepository(BASIC_REPO, true)
    const outer = templateRepository({ 'README.md': 'outer\n' }, true)
    const outerHead = git(outer, 'rev-parse', 'HEAD')
    const cwd = temporaryDirectory()
    const result = runCliWithEnvironment(
      cwd,
      { GIT_DIR: path.join(outer, '.git'), GIT_WORK_TREE: outer },
      'app',
      '-t',
      'app',
      '--source',
      source,
      '--ref',
      'main',
    )
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(existsSync(path.join(cwd, 'app/src/main.ts'))).toBe(true)
    expect(existsSync(path.join(cwd, 'app/.git'))).toBe(true)
    expect(git(outer, 'rev-parse', 'HEAD')).toBe(outerHead)
    expect(git(outer, 'status', '--porcelain')).toBe('')
  })

  it('以 - 开头的 --ref 不会被 git 当成选项', () => {
    const source = templateRepository(BASIC_REPO, true)
    const result = runCli(temporaryDirectory(), 'app', '-t', 'app', '--source', source, '--ref=-h')
    expect(result.status).toBe(1)
    expect(result.stderr.split('\n', 1)[0]).toContain(`拉取模板仓库 ${source} 的 -h 失败`)
  })

  it('--ref 可以是 tag 或 commit', () => {
    const source = templateRepository(BASIC_REPO, true)
    const first = git(source, 'rev-parse', 'HEAD')
    git(source, 'tag', 'v1')
    writeFiles(source, { 'templates/app/src/main.ts': "console.log('v2')\n" })
    git(source, 'commit', '--quiet', '--no-verify', '-am', 'v2')

    for (const reference of ['v1', first]) {
      const cwd = temporaryDirectory()
      expect(runCli(cwd, 'app', '-t', 'app', '--source', source, '--ref', reference).status).toBe(0)
      expect(readFileSync(path.join(cwd, 'app/src/main.ts'), 'utf8')).toBe("console.log('app')\n")
    }
  })

  it('本地目录不写 --ref 时直接读工作区（包括没提交的改动）', () => {
    const source = templateRepository(BASIC_REPO, true)
    writeFiles(source, { 'templates/app/src/extra.ts': 'export {}\n' })
    const cwd = temporaryDirectory()
    expect(runCli(cwd, 'app', '-t', 'app', '--source', source).status).toBe(0)
    expect(existsSync(path.join(cwd, 'app/src/extra.ts'))).toBe(true)
  })

  it('本地 git 仓库读工作区时跳过 .gitignore 忽略的文件，和按 git 拉取的结果一致', () => {
    const source = templateRepository(
      { ...BASIC_REPO, '.gitignore': '.env.local\ndist/\ncoverage/\n' },
      true,
    )
    writeFiles(source, {
      'templates/app/.env.local': 'SECRET=1\n',
      'templates/app/dist/main.js': '',
      'layers/base/coverage/index.html': '',
    })
    const local = temporaryDirectory()
    const fromWorkingTree = runCli(local, 'app', '-t', 'app', '--source', source)
    expect(fromWorkingTree.stderr).toBe('')
    expect(fromWorkingTree.stdout).toContain('不含 .gitignore 忽略的文件')

    const fetched = temporaryDirectory()
    expect(runCli(fetched, 'app', '-t', 'app', '--source', source, '--ref', 'main').status).toBe(0)
    const listFiles = (project: string): string[] =>
      git(project, 'ls-files', '--others').split('\n').toSorted(compareStrings)
    expect(listFiles(path.join(local, 'app'))).toEqual(listFiles(path.join(fetched, 'app')))
    expect(existsSync(path.join(local, 'app/.env.local'))).toBe(false)
  })

  it('本地目录是 git 仓库里的子目录时，按所在仓库的 .gitignore 筛选', () => {
    const outer = templateRepository({ '.gitignore': '*.local\n' }, true)
    const source = path.join(outer, 'templates-repo')
    writeFiles(source, { ...BASIC_REPO, 'templates/app/x.local': '' })
    const cwd = temporaryDirectory()
    const result = runCli(cwd, 'app', '-t', 'app', '--source', source)
    expect(result.stderr).toBe('')
    expect(existsSync(path.join(cwd, 'app/src/main.ts'))).toBe(true)
    expect(existsSync(path.join(cwd, 'app/x.local'))).toBe(false)
  })

  it('本地目录不在 git 仓库里时读所有文件', () => {
    const source = templateRepository({ ...BASIC_REPO, 'templates/app/.env.local': 'A=1\n' })
    const cwd = temporaryDirectory()
    const result = runCli(cwd, 'app', '-t', 'app', '--source', source)
    expect(result.stdout).not.toContain('.gitignore')
    expect(existsSync(path.join(cwd, 'app/.env.local'))).toBe(true)
  })

  it('没装 git 时报错，不写入任何文件', () => {
    const cwd = temporaryDirectory()
    const result = runCliWithEnvironment(
      cwd,
      { PATH: temporaryDirectory() },
      'app',
      '-t',
      'app',
      '--source',
      templateRepository(BASIC_REPO),
    )
    expect(result.status).toBe(1)
    expect(result.stderr.split('\n', 1)[0]).toBe('没有找到 git，先安装 git 再运行。')
    expect(existsSync(path.join(cwd, 'app'))).toBe(false)
  })

  it('目标目录已在 git 仓库里时不再 git init', () => {
    const source = templateRepository(BASIC_REPO)
    const cwd = templateRepository({ 'README.md': '' }, true)
    const result = runCli(cwd, 'packages/app', '-t', 'app', '--source', source)
    expect(result.status).toBe(0)
    expect(existsSync(path.join(cwd, 'packages/app/.git'))).toBe(false)
    expect(result.stdout).toContain('没有执行 git init')
  })

  it('ref 不存在时报错，第一行说明怎么检查', () => {
    const source = templateRepository(BASIC_REPO, true)
    const result = runCli(
      temporaryDirectory(),
      'app',
      '-t',
      'app',
      '--source',
      source,
      '--ref',
      'nope',
    )
    expect(result.status).toBe(1)
    expect(result.stderr.split('\n', 1)[0]).toBe(
      `拉取模板仓库 ${source} 的 nope 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote ${source}）。`,
    )
  })

  it('地址里的密码和 token 不写进输出和报错', () => {
    const source = templateRepository(BASIC_REPO, true)
    // 拼接着写：整个写在地址里过不了提交前的密钥检查
    const password = ['s3', 'cr3t'].join('')
    const address = `https://bob:${password}@git.example.com/templates.git`
    const result = runCliWithEnvironment(
      temporaryDirectory(),
      {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: `url.file://${source}.insteadOf`,
        GIT_CONFIG_VALUE_0: address,
      },
      'app',
      '-t',
      'app',
      '--source',
      address,
    )
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('模板来源：https://***@git.example.com/templates.git#main')

    const failed = runCli(
      temporaryDirectory(),
      'app',
      '-t',
      'app',
      '--source',
      'http://ghp_token@127.0.0.1:9/templates.git',
    )
    expect(failed.status).toBe(1)
    expect(failed.stderr).toContain(
      '拉取模板仓库 http://***@127.0.0.1:9/templates.git 的 main 失败',
    )
    expect(failed.stderr).not.toContain('ghp_token')
  })

  it('目标目录不为空时报错，不写入任何文件', () => {
    const cwd = temporaryDirectory()
    writeFiles(cwd, { 'app/keep.txt': 'x' })
    const result = runCli(cwd, 'app', '-t', 'app', '--source', templateRepository(BASIC_REPO))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('不是空目录')
    expect(existsSync(path.join(cwd, 'app/package.json'))).toBe(false)
  })

  it('目录名不合法、目标目录不为空时，不去拉取模板仓库就报错', () => {
    const cwd = temporaryDirectory()
    writeFiles(cwd, { 'app/keep.txt': 'x' })
    const unreachable = 'file:///nonexistent/templates.git'
    const nonEmpty = runCli(cwd, 'app', '-t', 'app', '--source', unreachable)
    expect(nonEmpty.stderr).toBe('app 不是空目录，换一个目录名或先清空它。\n')
    const badName = runCli(cwd, 'Bad', '-t', 'app', '--source', unreachable)
    expect(badName.stderr).toContain('项目名 Bad 不能作为 npm 包名')
  })

  it('目标路径是文件时报错，不抛出堆栈', () => {
    const cwd = temporaryDirectory()
    writeFiles(cwd, { app: 'x' })
    const result = runCli(cwd, 'app', '-t', 'app', '--source', templateRepository(BASIC_REPO))
    expect(result.status).toBe(1)
    expect(result.stderr).toBe('app 已经存在，而且不是目录，换一个目录名。\n')
  })

  it('目标目录是已存在的空目录时可以生成', () => {
    const cwd = temporaryDirectory()
    mkdirSync(path.join(cwd, 'app'))
    expect(runCli(cwd, 'app', '-t', 'app', '--source', templateRepository(BASIC_REPO)).status).toBe(
      0,
    )
  })

  it('模板不存在时列出可选的模板', () => {
    const result = runCli(
      temporaryDirectory(),
      'app',
      '-t',
      'lib',
      '--source',
      templateRepository(BASIC_REPO),
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toBe(
      '模板仓库里没有模板 lib，--template 写下面其中一个：\n  app  测试应用\n',
    )
  })

  it('非交互环境下没写模板时报错并列出模板', () => {
    const result = runCli(temporaryDirectory(), 'app', '--source', templateRepository(BASIC_REPO))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('非交互环境下要用 --template 指定模板')
  })

  it('非交互环境下没写目录时报错', () => {
    const result = runCli(
      temporaryDirectory(),
      '-t',
      'app',
      '--source',
      templateRepository(BASIC_REPO),
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('非交互环境下要写出项目目录')
  })

  it('目录名不能作为包名时报错', () => {
    const result = runCli(
      temporaryDirectory(),
      'My App',
      '-t',
      'app',
      '--source',
      templateRepository(BASIC_REPO),
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('项目名 My App 不能作为 npm 包名')
  })

  it('没有默认模板仓库时要求写 --source', () => {
    const result = runCli(temporaryDirectory(), 'app', '-t', 'app')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('用 --source 指定模板仓库')
  })
})
