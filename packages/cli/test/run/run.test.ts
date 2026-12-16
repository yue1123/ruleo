/**
 * run：在临时仓库里进程内运行（runCli）。直接运行时经测试用的 foreground 真实起 `pnpm run`，输出接进捕获的
 * stdout / stderr；选择列表和 Ctrl+C 要真终端，在 test/process.test.ts 里用伪终端测。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { run } from '../../src/plugins/run/index.ts'
import { runCli, runCommand } from '../../src/testing.ts'
import { project, workspace, failureOf, packageJson } from '../helpers.ts'

/** 打印收到的参数和所在目录。写成文件：`node -e` 会把后面的 `--json` 当成 node 自己的参数，`--` 也会被它吃掉 */
const SHOW_SCRIPT =
  'console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }))\n'
const SHOW = 'node show.mjs'

const FILES = {
  'package.json': packageJson(
    'root',
    { hello: 'echo 根目录', show: SHOW },
    { packageManager: 'pnpm@10.18.1', private: true },
  ),
  'show.mjs': SHOW_SCRIPT,
  'packages/web/package.json': packageJson('@demo/web', {
    dev: 'vite',
    show: SHOW,
    fail: 'exit 3',
  }),
  'packages/web/show.mjs': SHOW_SCRIPT,
  'packages/web/src/deep/.keep': '',
  'packages/tools/package.json': packageJson('tools', { build: 'tsc', test: 'vitest run' }),
  'packages/empty/package.json': { name: 'empty' },
}

interface Listed {
  description?: string
  package: string
  dir: string
  script: string
  command: string
}

async function listed(cwd: string, ...parameters: string[]): Promise<Listed[]> {
  const { exitCode, stdout, stderr } = await runCli(['run', '--json', ...parameters], { cwd })
  expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
  const { items } = JSON.parse(stdout) as { items: { data: Listed[] }[] }
  return items[0]?.data ?? []
}

/** 最后一行 JSON：脚本打印的 argv 和 cwd */
function shown(stdout: string): { argv: string[]; cwd: string } {
  const line = stdout.trim().split('\n').at(-1) ?? ''
  return JSON.parse(line) as { argv: string[]; cwd: string }
}

describe('--json：列出脚本', () => {
  it('根目录第一，其余按目录排序；没有脚本的包不出现', async () => {
    const root = workspace(FILES)
    expect(await listed(path.join(root, 'packages/web/src/deep'))).toEqual([
      { package: 'root', dir: '.', script: 'hello', command: 'echo 根目录' },
      { package: 'root', dir: '.', script: 'show', command: SHOW },
      { package: 'tools', dir: 'packages/tools', script: 'build', command: 'tsc' },
      { package: 'tools', dir: 'packages/tools', script: 'test', command: 'vitest run' },
      { package: '@demo/web', dir: 'packages/web', script: 'dev', command: 'vite' },
      { package: '@demo/web', dir: 'packages/web', script: 'show', command: SHOW },
      { package: '@demo/web', dir: 'packages/web', script: 'fail', command: 'exit 3' },
    ])
  })

  it('写了包就只列这个包的：包名、目录、短名都认', async () => {
    const root = workspace(FILES)
    for (const name of ['@demo/web', 'packages/web', './packages/web/', 'web']) {
      const scripts = await listed(root, name)
      expect(scripts.map((entry) => entry.script)).toEqual(['dev', 'show', 'fail'])
    }
    const rootScripts = await listed(root, '.')
    expect(rootScripts.map((entry) => entry.package)).toEqual(['root', 'root'])
  })

  it('带上 ruleo.config.ts 里写的说明，没写的不带这个字段', async () => {
    const root = workspace({
      ...FILES,
      'ruleo.config.ts': String.raw`export default {
        scriptInfo: {
          common: { dev: '启动开发' },
          packages: { tools: { build: '编译\n  输出到 dist  ' } },
        },
      }`,
    })
    const scripts = await listed(root)
    expect(scripts.map(({ script, description }) => [script, description])).toEqual([
      ['hello', undefined],
      ['show', undefined],
      // 换行和连续的空白压成一个空格：列表里一个脚本占一行
      ['build', '编译 输出到 dist'],
      ['test', undefined],
      ['dev', '启动开发'],
      ['show', undefined],
      ['fail', undefined],
    ])
  })

  it('scriptInfo 对不上时打警告，照常列出、照常运行', async () => {
    const root = workspace({
      ...FILES,
      'ruleo.config.ts': `export default { scriptInfo: { packages: { tools: { gone: '删掉了' } } } }`,
    })
    const listedRun = await runCli(['run', '--json'], { cwd: root })
    expect(listedRun.exitCode).toBe(0)
    expect(listedRun.stderr).toContain(
      "警告：去掉 ruleo.config.ts 的 scriptInfo.packages['tools']['gone']",
    )
    const ran = await runCli(['run', 'web', 'show'], { cwd: root })
    expect(ran.exitCode).toBe(0)
  })

  it('又写了脚本时报错：--json 只用来列出', async () => {
    const { exitCode, stdout } = await runCli(['run', '--json', 'web', 'dev'], {
      cwd: workspace(FILES),
    })
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({
      ok: false,
      error: {
        code: 'RUN_JSON_WITH_SCRIPT',
        message: '--json 只用来列出脚本；要运行就去掉 --json。',
      },
    })
  })
})

describe('写了包和脚本：直接运行', () => {
  it('在包目录里运行，stderr 先打一行等价命令，不输出状态行', async () => {
    const root = workspace(FILES)
    const { exitCode, stdout, stderr } = await runCli(['run', '@demo/web', 'show'], {
      cwd: path.join(root, 'packages/tools'),
    })
    expect(exitCode).toBe(0)
    expect(stderr).toBe('$ pnpm --filter @demo/web run show\n')
    expect(shown(stdout)).toEqual({ argv: [], cwd: path.join(root, 'packages/web') })
    expect(stdout).not.toMatch(/✓|✗/u)
  })

  it('根目录的脚本：等价命令写 pnpm -w', async () => {
    const root = workspace(FILES)
    const { exitCode, stdout, stderr } = await runCli(['run', '.', 'show'], {
      cwd: path.join(root, 'packages/web/src/deep'),
    })
    expect(exitCode).toBe(0)
    expect(stderr).toBe('$ pnpm -w run show\n')
    expect(shown(stdout).cwd).toBe(root)
  })

  it('不是 monorepo 时根目录不写 -w（pnpm 在工作区外不认 -w）', async () => {
    const root = project({
      'package.json': JSON.stringify(packageJson('solo', { show: SHOW })),
      'show.mjs': SHOW_SCRIPT,
    })
    const { exitCode, stderr } = await runCli(['run', '.', 'show'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stderr).toBe('$ pnpm run show\n')
  })

  it('包没写 name 时等价命令写 -C 和绝对路径：--filter 按目录名找不到它', async () => {
    const root = workspace({
      ...FILES,
      'packages/unnamed/package.json': { scripts: { show: SHOW } },
      'packages/unnamed/show.mjs': SHOW_SCRIPT,
    })
    const { stdout, stderr } = await runCli(['run', 'packages/unnamed', 'show'], { cwd: root })
    const directory = path.join(root, 'packages/unnamed')
    expect(shown(stdout).cwd).toBe(directory)
    expect(stderr).toBe(`$ pnpm -C ${directory} run show\n`)
  })

  it('脚本的退出码原样传出', async () => {
    const { exitCode, stdout } = await runCli(['run', 'web', 'fail'], { cwd: workspace(FILES) })
    expect(exitCode).toBe(3)
    expect(stdout).not.toMatch(/✓|✗/u)
  })

  it('-- 后面的词原样交给脚本：--json、--help 这类全局参数不被内核拿走，也不多出 --', async () => {
    const root = workspace(FILES)
    const { exitCode, stdout, stderr } = await runCli(
      ['run', 'web', 'show', '--', '--json', '--help', 'a b', "it's"],
      { cwd: root },
    )
    expect(exitCode).toBe(0)
    expect(shown(stdout).argv).toEqual(['--json', '--help', 'a b', "it's"])
    // 等价命令照着敲也对：带空格和引号的词加了引号
    expect(stderr).toBe(`$ pnpm --filter @demo/web run show --json --help 'a b' 'it'\\''s'\n`)
  })
})

describe('报错：第一行是改法', () => {
  it.each([
    {
      name: '包写错，给出最像的',
      argv: ['webb', 'dev'],
      code: 'RUN_UNKNOWN_PACKAGE',
      message:
        '没有 webb 这个包，你是不是想写 web：写包名、相对仓库根目录的目录或 .，pnpm ruleo run --json 列出所有脚本。',
    },
    {
      name: '包是空的（变量没有值），不当成根目录',
      argv: ['', 'show'],
      code: 'RUN_UNKNOWN_PACKAGE',
      message:
        '给 <包> 写上包名、相对仓库根目录的目录或 .：现在是空的，pnpm ruleo run --json 列出所有脚本。',
    },
    {
      name: '没有终端，只写了一个空的词',
      argv: [''],
      code: 'RUN_NO_TERMINAL',
      message:
        '写明要运行的包和脚本：pnpm ruleo run <包> <脚本>。没有终端（CI、agent、管道）时不能用选择列表，pnpm ruleo run --json 列出所有脚本。',
    },
    {
      name: '脚本写错，列出能运行的',
      argv: ['web', 'shwo'],
      code: 'RUN_UNKNOWN_SCRIPT',
      message: '@demo/web 没有 shwo 这个脚本，你是不是想写 show：可以运行的有 dev、show、fail。',
    },
    {
      name: '包里没有脚本',
      argv: ['empty', 'build'],
      code: 'RUN_UNKNOWN_SCRIPT',
      message: 'empty 的 package.json 里没有脚本：换一个包，pnpm ruleo run --json 列出所有脚本。',
    },
    {
      name: '没有终端又没写参数',
      argv: [],
      code: 'RUN_NO_TERMINAL',
      message:
        '写明要运行的包和脚本：pnpm ruleo run <包> <脚本>。没有终端（CI、agent、管道）时不能用选择列表，pnpm ruleo run --json 列出所有脚本。',
    },
    {
      name: '没有终端，只写了包：列出这个包的脚本',
      argv: ['web'],
      code: 'RUN_NO_TERMINAL',
      message: '写上脚本名：pnpm ruleo run web <脚本>，@demo/web 的脚本有 dev、show、fail。',
    },
    {
      name: '没有终端，只写了一个认不出的词',
      argv: ['zzz'],
      code: 'RUN_NO_TERMINAL',
      message:
        '写明要运行的包和脚本：pnpm ruleo run <包> <脚本>。没有终端（CI、agent、管道）时不能用选择列表，pnpm ruleo run --json 列出所有脚本。',
    },
  ])('$name', async ({ argv, code, message }) => {
    const root = workspace(FILES)
    const { exitCode, stdout, stderr } = await runCli(['run', ...argv], { cwd: root })
    expect({ exitCode, stdout }).toEqual({ exitCode: 2, stdout: '' })
    expect(stderr.split('\n', 1)[0]).toBe(message)

    const [name, script] = argv
    const error = await failureOf(
      runCommand(run(), 'run', { args: { package: name, script, args: [] }, cwd: root }),
    )
    expect(error).toMatchObject({ code, kind: 'usage', message })
  })

  it('几个包的短名相同：列出全名，不说没有这个包', async () => {
    const root = workspace({
      'packages/a/package.json': packageJson('@a/ui', { dev: 'vite' }),
      'packages/b/package.json': packageJson('@b/ui', { dev: 'vite' }),
    })
    const { exitCode, stdout } = await runCli(['run', 'ui', '--json'], { cwd: root })
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({
      error: {
        code: 'RUN_AMBIGUOUS_PACKAGE',
        message: '把 ui 换成 @a/ui、@b/ui 中的一个：这几个包去掉 scope 后同名。',
      },
    })
  })

  it('agent 和 CI 里也不打开选择列表', async () => {
    const terminal = { input: process.stdin, output: process.stdout }
    for (const environment of [{ CI: 'true' }, { CLAUDECODE: '1' }]) {
      const { exitCode, stderr } = await runCli(['run'], {
        cwd: workspace(FILES),
        env: environment,
        terminal,
      })
      expect(exitCode).toBe(2)
      expect(stderr).toMatch(/^写明要运行的包和脚本/u)
    }
  })
})
