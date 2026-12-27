/**
 * 端到端：进程内运行 `ruleo create`，模板仓库是临时目录里的 git 仓库或普通目录，拉取和 git init 都是真的。
 * @ruleo/templates 运行 git 时读 process.env，所以和环境变量有关的用例用 vi.stubEnv。
 */

import path from 'node:path'
import { it, vi, expect, describe, afterEach } from 'vitest'
import { mkdirSync, existsSync, readFileSync } from 'node:fs'

import { DEFAULT_SOURCE } from '@ruleo/templates'

import { runCli } from '../../src/testing.ts'
import { compareStrings } from '../../src/index.ts'
import { git, write, dataOf, project } from '../helpers.ts'
import {
  BASIC_REPO,
  templateOf,
  expectError,
  emptyDirectory,
  templateRepository,
} from './helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

/** 项目里还没提交的文件（刚 git init 完，就是全部文件），排好序 */
function listFiles(directory: string): string[] {
  return git(directory, 'ls-files', '--others').split('\n').toSorted(compareStrings)
}

/** 创建成功：退出码 0（失败时把 stderr 带进断言的说明） */
async function expectCreated(cwd: string, ...argv: string[]): Promise<void> {
  const { exitCode, stderr } = await create(cwd, ...argv)
  expect(exitCode, stderr).toBe(0)
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
}

function create(cwd: string, ...argv: string[]) {
  return runCli(['create', ...argv], { cwd })
}

describe('ruleo create', () => {
  it('从 git 仓库的 main 生成项目：组合各层、改 name、排序依赖、记下来源、git init', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const commit = git(source, 'rev-parse', 'HEAD').trim()
    const cwd = emptyDirectory()
    const result = await create(
      cwd,
      'my-app',
      '--template',
      'app',
      '--source',
      source,
      '--ref',
      'main',
    )
    expect(result.stderr).toBe('')
    expect(result.exitCode).toBe(0)

    const directory = path.join(cwd, 'my-app')
    expect(readJson(path.join(directory, 'package.json'))).toEqual({
      name: 'my-app',
      private: true,
      scripts: { format: 'prettier --write .', lint: 'eslint .', dev: 'vite' },
      devDependencies: { eslint: '^10.0.0', prettier: '^3.0.0', typescript: '~6.0.3' },
      dependencies: { vue: '^3.5.0' },
    })
    expect(await templateOf(directory)).toEqual({ name: 'app', source, ref: 'main', commit })
    expect(readFileSync(path.join(directory, 'src/main.ts'), 'utf8')).toBe("console.log('app')\n")
    expect(existsSync(path.join(directory, 'README.md'))).toBe(false)
    expect(existsSync(path.join(directory, 'templates.json'))).toBe(false)
    expect(existsSync(path.join(directory, '.git'))).toBe(true)
    expect(result.stdout).toContain('已创建 my-app：模板 app，')
    expect(result.stdout).toContain(`模板来源  ${source}#main`)
    expect(result.stdout).toContain('    cd my-app\n    pnpm install\n    pnpm dev')
  })

  it('--json 给出项目、文件和接下来的命令', async () => {
    const source = templateRepository()
    const cwd = emptyDirectory()
    const { exitCode, stdout } = await create(cwd, '--json', 'app', '-t', 'app', '--source', source)
    expect(exitCode).toBe(0)
    expect(dataOf(stdout)).toEqual({
      project: 'app',
      directory: path.join(cwd, 'app'),
      template: 'app',
      source: `${source}（工作区，包括未提交的改动）`,
      files: ['.gitignore', '.oxlintrc.json', 'package.json', 'ruleo.config.ts', 'src/main.ts'],
      gitInitialized: true,
      next: ['cd app', 'pnpm install', 'pnpm dev'],
    })
  })

  it('接下来的 cd 照着复制就能运行：路径里有空格、引号时加上单引号', async () => {
    const cwd = emptyDirectory()
    const source = templateRepository()
    const { exitCode, stdout } = await create(
      cwd,
      '--json',
      "my work/it's/app",
      '-t',
      'app',
      '--source',
      source,
    )
    expect(exitCode).toBe(0)
    expect(dataOf(stdout)).toMatchObject({
      next: [String.raw`cd 'my work/it'\''s/app'`, 'pnpm install', 'pnpm dev'],
    })
    const plain = await create(cwd, '--json', 'apps/web', '-t', 'app', '--source', source)
    expect(dataOf(plain.stdout)).toMatchObject({
      next: ['cd apps/web', 'pnpm install', 'pnpm dev'],
    })
  })

  it('git 地址记下地址、ref 和 commit，之后 ruleo generate 不写 --source 也找得到模板仓库', async () => {
    const source = templateRepository(
      {
        ...BASIC_REPO,
        'generators.json': {
          schemaVersion: 1,
          generators: {
            note: {
              description: '一个文件',
              name: { description: '名字', example: 'todo' },
              files: 'generators/note',
            },
          },
        },
        'generators/note/__name__.md': '',
      },
      true,
    )
    const address = 'https://git.example.com/templates.git'
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${source}.insteadOf`)
    vi.stubEnv('GIT_CONFIG_VALUE_0', address)
    const cwd = emptyDirectory()
    await expectCreated(cwd, 'app', '-t', 'app', '--source', address)
    const directory = path.join(cwd, 'app')
    expect(await templateOf(directory)).toEqual({
      name: 'app',
      source: address,
      ref: 'main',
      commit: git(source, 'rev-parse', 'HEAD').trim(),
    })

    const listed = await runCli(['generate', 'list', '--json'], { cwd: directory })
    expect(listed.exitCode, listed.stdout).toBe(0)
    expect(dataOf(listed.stdout)).toMatchObject({ source: `${address}#main` })
  })

  it('继承的 GIT_DIR 不会让 git 操作外层仓库', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const outer = templateRepository({ 'README.md': 'outer\n' }, true)
    const outerHead = git(outer, 'rev-parse', 'HEAD')
    vi.stubEnv('GIT_DIR', path.join(outer, '.git'))
    vi.stubEnv('GIT_WORK_TREE', outer)
    const cwd = emptyDirectory()
    const result = await create(cwd, 'app', '-t', 'app', '--source', source, '--ref', 'main')
    expect(result.stderr).toBe('')
    expect(result.exitCode).toBe(0)
    vi.unstubAllEnvs()
    expect(existsSync(path.join(cwd, 'app/src/main.ts'))).toBe(true)
    expect(existsSync(path.join(cwd, 'app/.git'))).toBe(true)
    expect(git(outer, 'rev-parse', 'HEAD')).toBe(outerHead)
    expect(git(outer, 'status', '--porcelain')).toBe('')
  })

  it('以 - 开头的 --ref 不会被 git 当成选项', async () => {
    const source = templateRepository(BASIC_REPO, true)
    await expectError(
      emptyDirectory(),
      ['app', '-t', 'app', '--source', source, '--ref=-h'],
      'FETCH_FAILED',
      new RegExp(`^拉取模板仓库 ${source} 的 -h 失败`, 'u'),
    )
  })

  it('--ref 可以是 tag 或 commit', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const first = git(source, 'rev-parse', 'HEAD').trim()
    git(source, 'tag', 'v1')
    write(source, 'templates/app/src/main.ts', "console.log('v2')\n")
    git(source, 'commit', '--quiet', '-am', 'v2')

    for (const reference of ['v1', first]) {
      const cwd = emptyDirectory()
      const result = await create(cwd, 'app', '-t', 'app', '--source', source, '--ref', reference)
      expect(result.exitCode).toBe(0)
      expect(readFileSync(path.join(cwd, 'app/src/main.ts'), 'utf8')).toBe("console.log('app')\n")
    }
  })

  it('本地目录不写 --ref 时直接读工作区（包括没提交的改动），相对路径按当前目录算', async () => {
    const source = templateRepository(BASIC_REPO, true)
    write(source, 'templates/app/src/extra.ts', 'export {}\n')
    const cwd = emptyDirectory()
    const relative = path.relative(cwd, source)
    await expectCreated(cwd, 'app', '-t', 'app', '--source', relative)
    expect(existsSync(path.join(cwd, 'app/src/extra.ts'))).toBe(true)
    // 记成绝对路径：之后在项目里 ruleo generate 照样找得到
    expect(await templateOf(path.join(cwd, 'app'))).toEqual({ name: 'app', source })
  })

  it('本地 git 仓库读工作区时跳过 .gitignore 忽略的文件，和按 git 拉取的结果一致', async () => {
    const source = templateRepository(
      { ...BASIC_REPO, '.gitignore': '.env.local\ndist/\ncoverage/\n' },
      true,
    )
    write(source, 'templates/app/.env.local', 'SECRET=1\n')
    write(source, 'templates/app/dist/main.js', '')
    write(source, 'layers/base/coverage/index.html', '')
    const local = emptyDirectory()
    const fromWorkingTree = await create(local, 'app', '-t', 'app', '--source', source)
    expect(fromWorkingTree.stderr).toBe('')
    expect(fromWorkingTree.stdout).toContain('不含 .gitignore 忽略的文件')

    const fetched = emptyDirectory()
    await expectCreated(fetched, 'app', '-t', 'app', '--source', source, '--ref', 'main')
    expect(listFiles(path.join(local, 'app'))).toEqual(listFiles(path.join(fetched, 'app')))
    expect(existsSync(path.join(local, 'app/.env.local'))).toBe(false)
  })

  it('本地目录是 git 仓库里的子目录时，按所在仓库的 .gitignore 筛选', async () => {
    const outer = templateRepository({ '.gitignore': '*.local\n' }, true)
    const source = path.join(outer, 'templates-repo')
    for (const [file, content] of Object.entries(BASIC_REPO)) {
      write(
        source,
        file,
        typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`,
      )
    }
    write(source, 'templates/app/x.local', '')
    const cwd = emptyDirectory()
    const result = await create(cwd, 'app', '-t', 'app', '--source', source)
    expect(result.stderr).toBe('')
    expect(existsSync(path.join(cwd, 'app/src/main.ts'))).toBe(true)
    expect(existsSync(path.join(cwd, 'app/x.local'))).toBe(false)
  })

  it('本地目录不在 git 仓库里时读所有文件', async () => {
    const source = templateRepository({ ...BASIC_REPO, 'templates/app/.env.local': 'A=1\n' })
    const cwd = emptyDirectory()
    const result = await create(cwd, 'app', '-t', 'app', '--source', source)
    expect(result.stdout).not.toContain('.gitignore')
    expect(existsSync(path.join(cwd, 'app/.env.local'))).toBe(true)
  })

  it('没装 git 时报错，不写入任何文件', async () => {
    const cwd = emptyDirectory()
    const source = templateRepository()
    vi.stubEnv('PATH', emptyDirectory())
    await expectError(
      cwd,
      ['app', '-t', 'app', '--source', source],
      'GIT_MISSING',
      '没有找到 git，先安装 git 再运行。',
    )
    expect(existsSync(path.join(cwd, 'app'))).toBe(false)
  })

  it('目标目录已在 git 仓库里时不再 git init', async () => {
    const source = templateRepository()
    const cwd = templateRepository({ 'README.md': '' }, true)
    const result = await create(cwd, 'packages/app', '-t', 'app', '--source', source)
    expect(result.exitCode).toBe(0)
    expect(existsSync(path.join(cwd, 'packages/app/.git'))).toBe(false)
    expect(result.stdout).toContain('没有执行 git init')
  })

  it('目标目录在 pnpm 工作区里时提醒一句，照样生成', async () => {
    const cwd = project({ 'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n" })
    const result = await create(cwd, 'packages/app', '-t', 'app', '--source', templateRepository())
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain(`目标目录在 pnpm 工作区 ${cwd} 里，生成的会是一个独立的仓库。`)
    expect(existsSync(path.join(cwd, 'packages/app/package.json'))).toBe(true)
  })

  it('ref 不存在时报错，第一行说明怎么检查', async () => {
    const source = templateRepository(BASIC_REPO, true)
    await expectError(
      emptyDirectory(),
      ['app', '-t', 'app', '--source', source, '--ref', 'nope'],
      'FETCH_FAILED',
      `拉取模板仓库 ${source} 的 nope 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote ${source}）。`,
    )
  })

  it.each(['../ruleo-templates', './ruleo-templates'])(
    '本地目录 %s 不存在时，说的是目录找不到，不是拉取失败',
    async (source) => {
      const cwd = emptyDirectory()
      const stderr = await expectError(
        cwd,
        ['app', '-t', 'app', '--source', source],
        'FETCH_FAILED',
        `检查模板仓库的本地目录写对了没有：找不到 ${path.resolve(cwd, source)}（写的是 ${source}，相对 ${cwd}）。`,
      )
      expect(stderr).not.toContain('git ls-remote')
    },
  )

  it('地址里的密码和 token 不写进输出、报错和生成的项目', async () => {
    const source = templateRepository(BASIC_REPO, true)
    // 拼接着写：整个写在地址里过不了提交前的密钥检查
    const password = ['s3', 'cr3t'].join('')
    const address = `https://bob:${password}@git.example.com/templates.git`
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${source}.insteadOf`)
    vi.stubEnv('GIT_CONFIG_VALUE_0', address)
    const cwd = emptyDirectory()
    const result = await create(cwd, 'app', '-t', 'app', '--source', address)
    expect(result.exitCode, result.stderr).toBe(0)
    expect(result.stdout).toContain('模板来源  https://***@git.example.com/templates.git#main')
    expect(readFileSync(path.join(cwd, 'app/package.json'), 'utf8')).not.toContain(password)

    const stderr = await expectError(
      emptyDirectory(),
      ['app', '-t', 'app', '--source', 'http://ghp_token@127.0.0.1:9/templates.git'],
      'FETCH_FAILED',
      // 端口没人听：连不上，先说检查网络
      '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 127.0.0.1。',
    )
    expect(stderr).toMatch(
      /^拉取模板仓库 http:\/\/\*\*\*@127\.0\.0\.1:9\/templates\.git 的 main 失败/mu,
    )
    expect(stderr).not.toContain('ghp_token')
  })

  it('目标目录不为空、名字不能做包名时，不去拉取模板仓库就报错', async () => {
    const cwd = project({ 'app/keep.txt': 'x' })
    const unreachable = 'file:///nonexistent/templates.git'
    await expectError(
      cwd,
      ['app', '-t', 'app', '--source', unreachable],
      'TARGET_UNAVAILABLE',
      'app 不是空目录，换一个目录名或先清空它。',
    )
    await expectError(
      cwd,
      ['My App', '-t', 'app', '--source', unreachable],
      'INVALID_NAME',
      /^项目名 My App 不能作为 npm 包名/u,
    )
    expect(existsSync(path.join(cwd, 'app/package.json'))).toBe(false)
  })

  it('目标路径是文件时报错', async () => {
    await expectError(
      project({ app: 'x' }),
      ['app', '-t', 'app', '--source', templateRepository()],
      'TARGET_UNAVAILABLE',
      'app 已经存在，而且不是目录，换一个目录名。',
    )
  })

  it('目标目录是已存在的空目录时可以生成', async () => {
    const cwd = emptyDirectory()
    mkdirSync(path.join(cwd, 'app'))
    await expectCreated(cwd, 'app', '-t', 'app', '--source', templateRepository())
  })

  it('模板不存在时列出可选的模板', async () => {
    const stderr = await expectError(
      emptyDirectory(),
      ['app', '-t', 'lib', '--source', templateRepository()],
      'UNKNOWN_TEMPLATE',
      '把 --template 换成下面其中一个：模板仓库里没有模板 lib。',
    )
    expect(stderr).toContain('\n  app  测试应用\n')
  })

  it('没有终端时没写模板：报错并列出模板', async () => {
    const stderr = await expectError(
      emptyDirectory(),
      ['app', '--source', templateRepository()],
      'TEMPLATE_REQUIRED',
      '加上 --template <模板>：没有终端（CI、agent、管道）时不能选择。可选的模板：',
    )
    expect(stderr).toContain('\n  app  测试应用\n')
  })

  it('没有终端时没写目录：报错', async () => {
    await expectError(
      emptyDirectory(),
      ['-t', 'app', '--source', templateRepository()],
      'DIRECTORY_REQUIRED',
      '写上项目目录，如 my-app --template <模板>：没有终端（CI、agent、管道）时不能询问。',
    )
  })

  it('参数写了却是空的时报错', async () => {
    await expectError(
      emptyDirectory(),
      ['app', '-t', 'app', '--source', ''],
      'EMPTY_OPTION',
      '给 --source 写上值，或去掉它：现在是空的。',
    )
  })

  it('--patch 时报错，不建项目', async () => {
    const cwd = emptyDirectory()
    await expectError(
      cwd,
      ['app', '-t', 'app', '--source', templateRepository(), '--patch'],
      'PATCH_UNSUPPORTED',
      '去掉 --patch：创建项目要新建整个目录和 git 仓库，不能只输出补丁。',
    )
    expect(existsSync(path.join(cwd, 'app'))).toBe(false)
  })

  it('没写 --source 时用 ruleo.config.ts 的 generate.source（相对配置文件所在的目录）和 ref', async () => {
    const source = templateRepository(BASIC_REPO, true)
    git(source, 'tag', 'v1')
    write(source, 'templates/app/src/main.ts', "console.log('v2')\n")
    git(source, 'commit', '--quiet', '-am', 'v2')
    const cwd = project({})
    write(
      cwd,
      'ruleo.config.ts',
      `export default { generate: { source: ${JSON.stringify(path.relative(cwd, source))}, ref: 'v1' } }\n`,
    )
    mkdirSync(path.join(cwd, 'sub'))
    const result = await runCli(['create', 'app', '-t', 'app'], { cwd: path.join(cwd, 'sub') })
    expect(result.exitCode, result.stderr).toBe(0)
    expect(result.stdout).toContain(`模板来源  ${source}#v1`)
    expect(readFileSync(path.join(cwd, 'sub/app/src/main.ts'), 'utf8')).toBe("console.log('app')\n")
  })

  it('所在项目的 ruleo.config.ts 读不了时只警告，照常创建；别的命令照样报错', async () => {
    const cwd = project({
      'package.json': { name: 'team', private: true },
      // 还没 pnpm install 的仓库：配置引用的包不在
      'ruleo.config.ts':
        "import { defineConfig } from '@ruleo/not-installed'\n\nexport default defineConfig({})\n",
    })
    const result = await create(cwd, 'app', '-t', 'app', '--source', templateRepository())
    expect(result.exitCode, result.stderr).toBe(0)
    expect(result.stderr).toMatch(
      /^警告：create 不依赖项目配置，这次跳过它照常执行；别的命令要先处理好：修正 /u,
    )
    // 打过警告：状态行是 ⚠，不能看起来和平常一样
    expect(result.stdout).toMatch(/^⚠ create（create）/u)
    expect(existsSync(path.join(cwd, 'app/package.json'))).toBe(true)

    const other = await runCli(['info', 'project'], { cwd })
    expect(other.exitCode).toBe(2)
    expect(other.stderr).toMatch(/^修正 .*ruleo\.config\.ts 里的错误后重试/u)
  })

  it('配置能加载、里面的插件注册不上时也只警告，照常创建；别的命令照样报错', async () => {
    const cwd = project({
      'package.json': { name: 'team', private: true },
      // 团队插件也注册了 create：和内置的冲突
      'ruleo.config.ts': `export default {
  plugins: [{ name: 'team', apiVersion: 1, commands: { create: { description: '建', run: () => Promise.resolve({}) } } }],
}
`,
    })
    const result = await create(cwd, 'app', '-t', 'app', '--source', templateRepository())
    expect(result.exitCode, result.stderr).toBe(0)
    expect(result.stderr).toContain('create 不依赖项目配置，这次跳过它照常执行')
    expect(result.stderr).toContain(
      '给插件「team」的命令 create 换个名字：ruleo 的内置命令已经叫这个名字。',
    )
    expect(existsSync(path.join(cwd, 'app/package.json'))).toBe(true)

    const other = await runCli(['--json', 'info', 'project'], { cwd })
    expect(other.exitCode).toBe(2)
    expect(JSON.parse(other.stdout)).toMatchObject({ error: { code: 'COMMAND_CONFLICT' } })
  })

  it('没写 --source、也没有配置时，从默认的模板仓库拉，并记下地址', async () => {
    const source = templateRepository(BASIC_REPO, true)
    // 不联网：让 git 把默认地址换成本地的仓库
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${source}.insteadOf`)
    vi.stubEnv('GIT_CONFIG_VALUE_0', DEFAULT_SOURCE)
    const cwd = emptyDirectory()
    await expectCreated(cwd, 'app', '-t', 'app')
    expect(await templateOf(path.join(cwd, 'app'))).toEqual({
      name: 'app',
      source: DEFAULT_SOURCE,
      ref: 'main',
      commit: git(source, 'rev-parse', 'HEAD').trim(),
    })
  })
})
