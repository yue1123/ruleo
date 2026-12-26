/**
 * 整条命令行的行为：在临时项目里写 ruleo.config.ts 和 .ts 插件，在当前进程里走完整的流程
 * （读配置 → 注册 → 解析 → 执行 → 输出）。进程外壳管的事在 process.test.ts。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, expect, describe } from 'vitest'
import { styleText, stripVTControlCharacters } from 'node:util'

import type { Terminal } from '../src/index.ts'
import type { Runnable } from '../src/core/registry/create.ts'
import type { CliError, ErrorCode } from '../src/core/errors.ts'

import { runCli } from '../src/testing.ts'
import { invoke } from '../src/core/run/invoke.ts'
import { createTrace } from '../src/core/trace.ts'
import { ERROR_KINDS } from '../src/core/errors.ts'
import { AGENT_VARIABLES } from '../src/core/io.ts'
import { createRegistry } from '../src/core/registry/create.ts'
import { API, project, failureOf, HELLO_PROJECT } from './helpers.ts'

/** 期望的颜色码照内核的做法生成：不看运行用例的进程接没接着终端 */
const RAW = { validateStream: false }

interface JsonOutput {
  ok: boolean
  items: Record<string, unknown>[]
  error?: { code: string; kind: string; message: string }
}

async function runJson(cwd: string, ...argv: string[]): Promise<JsonOutput & { exitCode: number }> {
  // 写在最前面：argv 里有 -- 时，写在后面会被当成位置参数
  const { exitCode, stdout } = await runCli(['--json', ...argv], { cwd })
  return { ...(JSON.parse(stdout) as JsonOutput), exitCode }
}

describe('帮助', () => {
  it('列出命令、子命令和各自来自哪个插件', async () => {
    const { exitCode, stdout, stderr } = await runCli(['--help'], { cwd: project(HELLO_PROJECT) })
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    expect(stdout).toMatch(/^ {2}check +跑所有检查，汇总结果（check）$/mu)
    expect(stdout).toMatch(/^ {4}hello:all issue +总是发现一个问题（hello）$/mu)
    expect(stdout).toMatch(/^ {2}hello:greet +打个招呼（hello）$/mu)
    expect(stdout).toMatch(/^ {2}hello:sub +带子命令（hello）$/mu)
    expect(stdout).toMatch(/^ {4}hello:sub echo +原样返回参数（hello）$/mu)
  })

  it('不写命令和写 --help 一样', async () => {
    const cwd = project(HELLO_PROJECT)
    expect(await runCli([], { cwd })).toEqual(await runCli(['--help'], { cwd }))
  })

  it('命令的帮助按声明列出位置参数、参数和它们的限制', async () => {
    const { stdout } = await runCli(['hello:greet', '--help'], { cwd: project(HELLO_PROJECT) })
    expect(stdout).toContain(
      '用法：pnpm ruleo hello:greet <who> [<others...>] [--loud] [--times <值>] [--tone <值>] [--tag <值>] --from <值>',
    )
    expect(stdout).toContain('-l, --loud')
    expect(stdout).toContain('说几遍（默认 1）')
    expect(stdout).toContain('语气（可选值：warm、cold）')
    expect(stdout).toContain('标签（可以写多次）')
    expect(stdout).toContain('谁说的（必填）')
  })

  it('一次可以执行几条的命令：帮助列出子命令，写了一条只看那一条', async () => {
    const cwd = project(HELLO_PROJECT)
    const { stdout } = await runCli(['hello:all', '--help'], { cwd })
    expect(stdout).toContain('用法：pnpm ruleo hello:all [子命令...]')
    expect(stdout).toMatch(/^ {2}issue +总是发现一个问题$/mu)
    const issue = await runCli(['hello:all', 'issue', '--help'], { cwd })
    expect(issue.stdout).toBe(
      '用法：pnpm ruleo hello:all issue [--json] [--patch] [--debug]\n\n总是发现一个问题（hello）\n',
    )
  })

  it('带子命令的命令的帮助列出子命令和默认的那条', async () => {
    const { stdout } = await runCli(['hello:sub', '--help'], { cwd: project(HELLO_PROJECT) })
    expect(stdout).toContain('用法：pnpm ruleo hello:sub [子命令] [参数]')
    expect(stdout).toContain('子命令（不写时执行 echo）：')
    expect(stdout).toMatch(/^ {2}pass +总是通过$/mu)
    expect(stdout).toContain('运行 pnpm ruleo hello:sub <子命令> --help 查看子命令的参数。')
  })

  it('子命令的帮助只有它自己的参数', async () => {
    const cwd = project(HELLO_PROJECT)
    const { stdout } = await runCli(['hello:sub', 'echo', '--help'], { cwd })
    expect(stdout).toContain('用法：pnpm ruleo hello:sub echo [--word <值>]')
    expect(stdout).toContain('原样返回参数（hello）')
    expect(stdout).toContain('-w, --word <值>')
    expect(stdout).not.toContain('pass')
    const pass = await runCli(['hello:sub', 'pass', '--help'], { cwd })
    expect(pass.stdout).not.toContain('--word')
  })

  it('看帮助时不校验别的参数', async () => {
    const { exitCode } = await runCli(['hello:greet', '--nope', '--help'], {
      cwd: project(HELLO_PROJECT),
    })
    expect(exitCode).toBe(0)
  })

  it('--help --json 输出结构化的命令列表', async () => {
    const { stdout } = await runCli(['--help', '--json'], { cwd: project(HELLO_PROJECT) })
    const { commands } = JSON.parse(stdout) as {
      commands: { name: string; plugin: string; multiple?: boolean }[]
    }
    // 内置的排在前面，后面是配置里的插件；multiple 只有带子命令的命令有
    expect(commands.map((command) => [command.name, command.plugin, command.multiple])).toEqual([
      ['check', 'check', true],
      ['info', 'info', true],
      ['turbo-discover', 'turbo-discover', undefined],
      ['run', 'run', undefined],
      ['deps', 'deps', false],
      ['i18n', 'i18n', undefined],
      ['create', 'create', undefined],
      ['upgrade-template', 'create', undefined],
      ['generate', 'generate', false],
      ['templates', 'templates', false],
      ['ai', 'ai', false],
      ['self-update', 'self-update', undefined],
      ['changelog', 'self-update', undefined],
      ['completion', 'completion', undefined],
      ['bug', 'bug', undefined],
      ['hello:greet', 'hello', undefined],
      ['hello:context', 'hello', undefined],
      ['hello:broken', 'hello', undefined],
      ['hello:all', 'hello', true],
      ['hello:sub', 'hello', false],
    ])
    const all = commands.find((command) => command.name === 'hello:all')
    expect(all).toMatchObject({
      subcommands: [{ name: 'hello:all pass' }, { name: 'hello:all issue' }],
    })
    expect(all).not.toHaveProperty('defaultSubcommand')
    expect(commands.at(-1)).toMatchObject({
      defaultSubcommand: 'echo',
      subcommands: [
        {
          name: 'hello:sub echo',
          plugin: 'hello',
          args: { options: { word: { type: 'string' } }, positionals: [] },
        },
        { name: 'hello:sub pass', plugin: 'hello', args: { options: {}, positionals: [] } },
      ],
    })
  })

  it('子命令的 --help --json 只有这一条，name 是全名', async () => {
    const { stdout } = await runCli(['hello:sub', 'echo', '--help', '--json'], {
      cwd: project(HELLO_PROJECT),
    })
    expect(JSON.parse(stdout)).toEqual({
      commands: [
        {
          name: 'hello:sub echo',
          description: '原样返回参数',
          plugin: 'hello',
          args: {
            options: { word: { type: 'string', short: 'w', description: '要返回的词' } },
            positionals: [],
          },
        },
      ],
    })
  })

  it.each([
    ['td', 'turbo-discover'],
    ['g', 'generate'],
    ['up', 'self-update'],
    ['r', 'run'],
    ['issue', 'bug'],
  ])('内置命令的别名 %s 等于 %s', async (alias, name) => {
    const { exitCode, stdout } = await runCli([alias, '--help'], { cwd: project({}) })
    expect(exitCode).toBe(0)
    expect(stdout).toMatch(
      new RegExp(String.raw`^用法：pnpm ruleo ${name} .*\n\n.+\n别名：${alias}\n`, 'u'),
    )
  })

  it('没有配置文件时只有内置命令', async () => {
    const { exitCode, stdout } = await runCli(['--help'], { cwd: project({}) })
    expect(exitCode).toBe(0)
    expect(stdout).toContain('check')
    expect(stdout).not.toContain('hello')
  })
})

describe('执行命令', () => {
  it('参数按声明解析：位置参数、简写、数字、多次、默认值', async () => {
    const { exitCode, items } = await runJson(
      project(HELLO_PROJECT),
      'hello:greet',
      'a',
      'b',
      'c',
      '-l',
      '--times=2',
      '--tag',
      'x',
      '--tag=y',
      '--from',
      'me',
    )
    expect(exitCode).toBe(0)
    expect(items).toEqual([
      {
        name: 'hello:greet',
        plugin: 'hello',
        status: 'ok',
        durationMs: expect.any(Number) as number,
        ok: true,
        data: {
          args: { who: 'a', others: ['b', 'c'], loud: true, times: 2, tag: ['x', 'y'], from: 'me' },
        },
        text: 'hi a、b、c!\nhi a、b、c!',
      },
    ])
  })

  it('没写的参数：有默认值的用默认值，可以写多次的是空数组，其余没有', async () => {
    const { items } = await runJson(project(HELLO_PROJECT), 'hello:greet', 'a', '--from', 'me')
    expect(items[0]?.data).toEqual({
      args: { who: 'a', others: [], times: 1, tag: [], from: 'me' },
    })
  })

  it('开关可以写成 --no-名字，-- 之后的都是位置参数', async () => {
    const { items } = await runJson(
      project(HELLO_PROJECT),
      'hello:greet',
      '--no-loud',
      '--from=me',
      '--',
      'a',
      '--loud',
    )
    expect(items[0]?.data).toMatchObject({ args: { who: 'a', others: ['--loud'], loud: false } })
  })

  it('全局参数写在命令名前后都行', async () => {
    const cwd = project(HELLO_PROJECT)
    const before = await runCli(['--json', 'hello:greet', 'a', '--from', 'me'], { cwd })
    expect(before.exitCode).toBe(0)
    expect(JSON.parse(before.stdout)).toMatchObject({ ok: true })
  })

  it('文字模式：一行状态，后面是 text', async () => {
    const { exitCode, stdout } = await runCli(['hello:greet', 'a', '--from', 'me'], {
      cwd: project(HELLO_PROJECT),
    })
    expect(exitCode).toBe(0)
    expect(stdout).toBe('✓ hello:greet（hello）\nhi a\n')
  })
})

describe('把终端交给子进程：foreground 和 exitCode', () => {
  // 测试里的 foreground 用管道起子进程，输出收进 stdout / stderr；真实的终端交接在 process.test.ts
  const HANDOVER = {
    'ruleo.config.ts': `
const run = (handler) => async () => ({ run: handler })
const child = (script) => run(async ({ foreground, cwd }) => {
  const code = await foreground(process.execPath, ['-e', script], { cwd })
  return { ok: code === 0, exitCode: code }
})
export default {
  plugins: [{
    name: 'p',
    apiVersion: 1,
    commands: {
      exit3: { description: '退出码 3', run: child('console.log("子进程的 stdout"); console.error("子进程的 stderr"); process.exit(3)') },
      killed: { description: '被信号结束', run: child('process.kill(process.pid, "SIGTERM")') },
      note: { description: '带正文', run: run(() => ({ ok: true, exitCode: 0, text: '正文照常输出' })) },
    },
  }],
}
`,
  }

  it('按子进程的退出码退出，不输出状态行', async () => {
    const cwd = project(HANDOVER)
    expect(await runCli(['exit3'], { cwd })).toEqual({
      exitCode: 3,
      stdout: '子进程的 stdout\n',
      stderr: '子进程的 stderr\n',
    })
  })

  it('子进程被信号结束时，退出码是 128 + 信号编号', async () => {
    const { exitCode, stdout } = await runCli(['killed'], { cwd: project(HANDOVER) })
    expect({ exitCode, stdout }).toEqual({ exitCode: 143, stdout: '' })
  })

  it('设了 exitCode 时 text 照常输出', async () => {
    expect(await runCli(['note'], { cwd: project(HANDOVER) })).toEqual({
      exitCode: 0,
      stdout: '正文照常输出\n',
      stderr: '',
    })
  })
})

describe('上下文', () => {
  const NESTED = {
    ...HELLO_PROJECT,
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'packages/a/package.json': JSON.stringify({ name: 'a' }),
    'packages/a/src/keep.txt': '',
  }

  it('root 是配置文件所在的目录，cwd 是运行时所在的目录，options 是传给插件的选项', async () => {
    const root = project(NESTED)
    const cwd = path.join(root, 'packages/a/src')
    const { items } = await runJson(cwd, 'hello:context')
    expect(items[0]?.data).toEqual({
      cwd,
      root,
      config: {},
      options: { greeting: 'hi' },
      mode: {
        json: true,
        patch: false,
        debug: false,
        interactive: false,
        agent: false,
        color: false,
      },
      aborted: false,
      packages: ['.', 'packages/a'],
      hasTerminal: false,
    })
  })

  it('config 是 ruleo.config.ts 里 plugins 以外的设置', async () => {
    const cwd = project({
      ...HELLO_PROJECT,
      'ruleo.config.ts': `
import { defineConfig } from '${API}'

import { hello } from './hello.ts'

export default defineConfig({
  plugins: [hello({ greeting: 'hi' })],
  scriptInfo: { common: { dev: '启动' } },
  generate: { source: 'git@example.com:team/templates.git', ref: 'v1' },
})
`,
    })
    const { items } = await runJson(cwd, 'hello:context')
    expect(items[0]?.data).toMatchObject({
      config: {
        scriptInfo: { common: { dev: '启动' } },
        generate: { source: 'git@example.com:team/templates.git', ref: 'v1' },
      },
    })
    expect(items[0]?.data).not.toHaveProperty('config.plugins')
  })

  it('mode：接着终端才能提问，CI 和 agent 不行；能提问时才给 terminal', async () => {
    const cwd = project(HELLO_PROJECT)
    // 只看 mode，用不到流本身
    const terminal = { input: {}, output: {} } as Terminal
    const context = async (
      options: Parameters<typeof runCli>[1],
      ...flags: string[]
    ): Promise<unknown> => {
      const { stdout } = await runCli(['hello:context', '--json', ...flags], { cwd, ...options })
      const { mode, hasTerminal } = (
        JSON.parse(stdout) as { items: { data: { mode: object; hasTerminal: boolean } }[] }
      ).items[0]?.data ?? { mode: {}, hasTerminal: false }
      return { ...mode, hasTerminal }
    }
    expect(await context({ terminal })).toMatchObject({
      interactive: true,
      agent: false,
      hasTerminal: true,
    })
    expect(await context({ terminal, env: { CI: 'true' } })).toMatchObject({
      interactive: false,
      hasTerminal: false,
    })
    for (const name of AGENT_VARIABLES) {
      const environment = { [name]: '1' }
      expect(await context({ terminal, env: environment }), name).toMatchObject({
        interactive: false,
        agent: true,
        hasTerminal: false,
      })
      expect(await context({ terminal, env: environment, stdoutIsTTY: true }), name).toMatchObject({
        color: false,
      })
    }
    // 编辑器里所有终端都有的变量说明不了是谁在敲命令；写成关掉的也不算
    for (const environment of [
      { CURSOR_TRACE_ID: 'x', TERM_PROGRAM: 'vscode', ANTIGRAVITY_CLI_ALIAS: 'agy' },
      { AI_AGENT: '', CURSOR_AGENT: '0', CODEX_CI: 'false' },
    ]) {
      expect(await context({ terminal, env: environment })).toMatchObject({
        agent: false,
        hasTerminal: true,
      })
    }
    expect(await context({})).toMatchObject({ interactive: false, hasTerminal: false })
    expect(await context({ env: { RULEO_DEBUG: '1' } })).toMatchObject({ debug: true })

    // --patch 时 stdout 只有 patch：context.ts 把 mode 也放进了 patch
    const patch = await runCli(['hello:context', '--patch'], { cwd })
    expect(JSON.parse(patch.stdout)).toMatchObject({ patch: true, json: false })
  })

  it('console 和 log 都写到 stderr，stdout 只有结果；log.debug 只在 --debug 时输出', async () => {
    const cwd = project(HELLO_PROJECT)
    const quiet = await runCli(['hello:context', '--json'], { cwd })
    expect(() => JSON.parse(quiet.stdout) as unknown).not.toThrow()
    expect(quiet.stderr).toBe('console.log 的内容\nlog.info 的内容\n警告：log.warn 的内容\n')

    const debug = await runCli(['hello:context', '--json', '--debug'], { cwd })
    expect(() => JSON.parse(debug.stdout) as unknown).not.toThrow()
    expect(debug.stderr).toContain('log.debug 的内容')
  })

  it('stdout 只有结果：console.dir、加载配置时打的日志也写到 stderr', async () => {
    const cwd = project({
      'ruleo.config.ts': `
console.log('加载配置')
export default { plugins: [{ name: 'p', apiVersion: 1, commands: { go: { description: 'x', run: async () => ({ run: () => {
  console.dir({ a: 1 })
  console.table([1])
  return { ok: true }
} }) } } }] }
`,
    })
    const { stdout, stderr } = await runCli(['go', '--json'], { cwd })
    expect(JSON.parse(stdout)).toMatchObject({ ok: true })
    expect(stderr).toContain('加载配置\n{ a: 1 }\n')
  })

  it('--debug 在 stderr 列出每一步：找到的配置、注册了什么、加载和执行了哪个模块', async () => {
    const cwd = project(HELLO_PROJECT)
    const { stderr } = await runCli(['hello:context', '--debug'], { cwd })
    expect(stderr).toContain(`配置 ${path.join(cwd, 'ruleo.config.ts')}`)
    expect(stderr).toContain('注册了 14 个插件、20 条命令')
    expect(stderr).toMatch(/加载 hello:context 的模块（[\d.]+ms）/u)
    expect(stderr).toMatch(/执行 hello:context（[\d.]+ms）/u)
  })
})

describe('颜色', () => {
  /** 一条把 mode.color 写进正文的命令：看插件拿到的和状态行上的是不是一回事 */
  const PAINT_PROJECT = {
    'ruleo.config.ts': `
const paint = {
  name: 'paint',
  apiVersion: 1,
  commands: { paint: { description: '把 mode.color 写进正文', run: async () => ({ run: ({ mode }) => ({ ok: true, text: 'color=' + String(mode.color) }) }) } },
}
export default { plugins: [paint] }
`,
  }
  const PLAIN = '✓ paint（paint）\ncolor=false\n'
  const COLORED = `${styleText('green', '✓', RAW)} ${styleText('bold', 'paint', RAW)}${styleText('dim', '（paint）', RAW)}\ncolor=true\n`

  it.each<[title: string, options: Parameters<typeof runCli>[1], expected: string]>([
    ['stdout 没接着终端（管道、重定向）：不上色', {}, PLAIN],
    ['stdout 接着终端：状态行上色，插件拿到 mode.color', { stdoutIsTTY: true }, COLORED],
    // runCli 的 terminal 只管能不能提问：测交互的用例不会多出颜色码
    [
      '只给 terminal：不上色',
      { terminal: { input: process.stdin, output: process.stdout } },
      PLAIN,
    ],
    ['NO_COLOR：关掉', { stdoutIsTTY: true, env: { NO_COLOR: '1' } }, PLAIN],
    ['TERM=dumb：关掉', { stdoutIsTTY: true, env: { TERM: 'dumb' } }, PLAIN],
    ['由 agent 运行：关掉', { stdoutIsTTY: true, env: { CLAUDECODE: '1' } }, PLAIN],
    ['FORCE_COLOR：没接着终端也上色', { env: { FORCE_COLOR: '1' } }, COLORED],
    ['FORCE_COLOR 比 NO_COLOR 优先', { env: { FORCE_COLOR: '1', NO_COLOR: '1' } }, COLORED],
    ['FORCE_COLOR=0：接着终端也不上色', { stdoutIsTTY: true, env: { FORCE_COLOR: '0' } }, PLAIN],
  ])('%s', async (_title, options, expected) => {
    const { stdout } = await runCli(['paint'], { cwd: project(PAINT_PROJECT), ...options })
    expect(stdout).toBe(expected)
  })

  it('--json 是给程序读的：接着终端也没有颜色码，mode.color 是 false', async () => {
    const { stdout } = await runCli(['paint', '--json'], {
      cwd: project(PAINT_PROJECT),
      stdoutIsTTY: true,
    })
    expect(stdout).toBe(stripVTControlCharacters(stdout))
    expect(JSON.parse(stdout)).toMatchObject({ items: [{ text: 'color=false' }] })
  })
})

describe('子命令：每次执行一条', () => {
  it('执行写了的子命令，--json 里 name 是全名「命令 子命令」', async () => {
    const json = await runJson(project(HELLO_PROJECT), 'hello:sub', 'echo', '-w', 'hi')
    expect(json).toMatchObject({
      ok: true,
      exitCode: 0,
      items: [{ name: 'hello:sub echo', plugin: 'hello', data: { args: { word: 'hi' } } }],
    })
  })

  it('不写子命令时执行默认的那条，参数也归它', async () => {
    const cwd = project(HELLO_PROJECT)
    const json = await runJson(cwd, 'hello:sub', '--word', 'hi')
    expect(json.items).toMatchObject([{ name: 'hello:sub echo', data: { args: { word: 'hi' } } }])
    const text = await runCli(['hello:sub'], { cwd })
    expect(text).toMatchObject({ exitCode: 0, stdout: '✓ hello:sub echo（hello）\n' })
  })

  it('文字模式的状态行写全名', async () => {
    const { stdout } = await runCli(['hello:sub', 'pass'], { cwd: project(HELLO_PROJECT) })
    expect(stdout).toBe('✓ hello:sub pass（hello）\n')
  })

  it('--debug 的步骤里看得出是哪条子命令', async () => {
    const { stderr } = await runCli(['hello:sub', '--debug'], { cwd: project(HELLO_PROJECT) })
    expect(stderr).toContain('命令 hello:sub echo，仓库根目录')
    expect(stderr).toContain('加载 hello:sub echo 的模块')
    expect(stderr).toContain('执行 hello:sub echo')
  })

  it('只加载执行到的那条子命令的模块', async () => {
    const files = {
      'ruleo.config.ts': `
export default {
  plugins: [{
    name: 'p', apiVersion: 1,
    commands: { go: { description: 'x', subcommands: {
      ok: { description: '通过', run: async () => ({ run: () => ({ ok: true }) }) },
      broken: { description: '一加载就抛错', run: async () => { throw new Error('broken 被加载了') } },
    } } },
  }],
}
`,
    }
    expect(await runCli(['go', 'ok'], { cwd: project(files) })).toMatchObject({ exitCode: 0 })
  })
})

describe('子命令：一次执行几条', () => {
  it('不写子命令时全部执行，发现问题时退出码 1', async () => {
    const { exitCode, stdout } = await runCli(['hello:all'], { cwd: project(HELLO_PROJECT) })
    expect(exitCode).toBe(1)
    expect(stdout).toBe(
      '✓ hello:all pass（hello）\n✗ hello:all issue（hello）\n  - a.ts:1  改成 xxx [demo]\n',
    )
  })

  it('写了名字只跑写的那几条，顺序按写的来，重复的只算一次', async () => {
    const cwd = project(HELLO_PROJECT)
    const one = await runJson(cwd, 'hello:all', 'pass')
    expect(one.exitCode).toBe(0)
    expect(one.items.map((item) => item.name)).toEqual(['hello:all pass'])

    const both = await runJson(cwd, 'hello:all', 'issue', 'pass', 'issue')
    expect(both.items.map((item) => [item.name, item.status])).toEqual([
      ['hello:all issue', 'issues'],
      ['hello:all pass', 'ok'],
    ])
  })

  it('--debug 的步骤里列出要执行哪几条', async () => {
    const { stderr } = await runCli(['hello:all', '--debug'], { cwd: project(HELLO_PROJECT) })
    expect(stderr).toContain('命令 hello:all pass、hello:all issue，仓库根目录')
  })

  it('--patch 只输出各项给出的改法', async () => {
    const { exitCode, stdout } = await runCli(['hello:all', '--patch'], {
      cwd: project(HELLO_PROJECT),
    })
    expect(exitCode).toBe(1)
    expect(stdout).toBe('diff --git a/a.ts b/a.ts\n')
  })

  it('一条出错不影响其他的：其他的照常给出结果，退出码 2', async () => {
    const cwd = project({
      ...HELLO_PROJECT,
      'ruleo.config.ts': `
import { hello } from './hello.ts'
const crash = { name: 'crash', apiVersion: 1, subcommands: { 'hello:all': { boom: { description: '会抛错', run: () => import('./boom.ts') } } } }
export default { plugins: [hello({ greeting: 'hi' }), crash] }
`,
      'boom.ts': `export function run() { throw new Error('炸了') }`,
    })
    const text = await runCli(['hello:all'], { cwd })
    expect(text.exitCode).toBe(2)
    expect(text.stdout).toContain('✓ hello:all pass（hello）')
    expect(text.stdout).toContain(
      '! hello:all boom（crash）出错了\n  插件「crash」的 hello:all boom 出错了',
    )

    const json = await runJson(cwd, 'hello:all')
    expect(json.exitCode).toBe(2)
    expect(json.ok).toBe(false)
    expect(json.items.map((item) => [item.name, item.status])).toEqual([
      ['hello:all pass', 'ok'],
      ['hello:all issue', 'issues'],
      ['hello:all boom', 'error'],
    ])
    expect(json.items[2]?.error).toMatchObject({ code: 'PLUGIN_CRASHED', kind: 'plugin' })
  })

  it('不能设 exitCode：设了的那一条算出错，其他的照常，只选它一条也一样', async () => {
    const cwd = project({
      ...HELLO_PROJECT,
      'ruleo.config.ts': `
import { hello } from './hello.ts'
const exiting = { name: 'exiting', apiVersion: 1, subcommands: { 'hello:all': { exit: { description: '设了 exitCode', run: async () => ({ run: () => ({ ok: true, exitCode: 0 }) }) } } } }
export default { plugins: [hello({ greeting: 'hi' }), exiting] }
`,
    })
    const json = await runJson(cwd, 'hello:all')
    expect(json.exitCode).toBe(2)
    expect(json.items.map((item) => [item.name, item.status])).toEqual([
      ['hello:all pass', 'ok'],
      ['hello:all issue', 'issues'],
      ['hello:all exit', 'error'],
    ])
    expect(json.items[2]?.error).toMatchObject({
      code: 'PLUGIN_INVALID_RESULT',
      message: expect.stringContaining('exitCode 只有一次只执行一条的命令和子命令能设') as string,
    })
    const alone = await runJson(cwd, 'hello:all', 'exit')
    expect(alone).toMatchObject({ exitCode: 2, items: [{ status: 'error' }] })
  })

  it('拿到命令上共用的参数和自己插件的选项，日志带上子命令的全名；参数写在名字前面也行', async () => {
    const cwd = project({
      'ruleo.config.ts': `
const owner = {
  name: 'owner',
  apiVersion: 1,
  commands: { scan: { description: '扫描', multiple: true, args: { options: { depth: { type: 'number', default: 1, description: '深度' } } }, subcommands: {} } },
}
const one = {
  name: 'one',
  apiVersion: 1,
  options: { color: 'red' },
  subcommands: { scan: { files: { description: '扫文件', run: async () => ({ run: ({ args, options, log }) => { log.info('开始'); return { ok: true, data: { args, options } } } }) } } },
}
export default { plugins: [one, owner] }
`,
    })
    const { exitCode, stdout, stderr } = await runCli(['scan', '--depth', '3', '--json'], { cwd })
    expect(exitCode).toBe(0)
    expect((JSON.parse(stdout) as JsonOutput).items[0]?.data).toEqual({
      args: { depth: 3 },
      options: { color: 'red' },
    })
    expect(stderr).toBe('[scan files] 开始\n')

    const before = await runJson(cwd, 'scan', '--depth', '3', 'files')
    expect(before.items).toMatchObject([{ name: 'scan files', data: { args: { depth: 3 } } }])
  })

  it('还没有子命令时说明怎么加，退出码 0', async () => {
    const cwd = project({
      'ruleo.config.ts': `export default { plugins: [{ name: 'p', apiVersion: 1, commands: { audit: { description: '审查', multiple: true, subcommands: {} } } }] }`,
    })
    const { exitCode, stdout } = await runCli(['audit'], { cwd })
    expect(exitCode).toBe(0)
    expect(stdout).toBe('audit 还没有子命令：插件在 subcommands.audit 里添加。\n')
  })
})

// HELLO_PROJECT 里的 broken.ts 一加载就抛错：上面的用例能通过，说明 --help 和其他命令都没有加载它
describe('懒加载', () => {
  it('只有执行到的命令才加载 run 模块', async () => {
    const { exitCode, stderr } = await runCli(['hello:broken'], { cwd: project(HELLO_PROJECT) })
    expect(exitCode).toBe(2)
    expect(stderr).toContain('插件「hello」的 hello:broken 出错了')
    expect(stderr).toContain('broken.ts 被加载了')
  })

  it('命令的 --help 只读声明', async () => {
    const { exitCode, stdout } = await runCli(['hello:broken', '--help'], {
      cwd: project(HELLO_PROJECT),
    })
    expect(exitCode).toBe(0)
    expect(stdout).toContain('用来确认别的命令不会加载它')
  })
})

describe('报错：退出码 2，第一行是改法，带稳定的 code', () => {
  const PLUGIN = (body: string): Record<string, string> => ({
    'ruleo.config.ts': `
import { UsageError } from '${API}'
const run = (handler) => async () => ({ run: handler })
export default { plugins: [{ name: 'p', apiVersion: 1, ${body} }] }
`,
  })

  const CASES = (
    [
      [
        '命令不存在',
        HELLO_PROJECT,
        ['nope'],
        'UNKNOWN_COMMAND',
        '没有 nope 这个命令：运行 pnpm ruleo --help 查看所有命令。',
      ],
      [
        '命令名写错时给出相近的',
        HELLO_PROJECT,
        ['hello:gret'],
        'UNKNOWN_COMMAND',
        '没有 hello:gret 这个命令，你是不是想写 hello:greet',
      ],
      [
        '查看不存在的命令的帮助',
        HELLO_PROJECT,
        ['nope', '--help'],
        'UNKNOWN_COMMAND',
        '没有 nope 这个命令',
      ],
      [
        '一次可以执行几条时，其中一条不存在',
        HELLO_PROJECT,
        ['hello:all', 'pass', 'isue'],
        'UNKNOWN_SUBCOMMAND',
        'hello:all 没有 isue 这个子命令，你是不是想写 issue：可以写 pass、issue，运行 pnpm ruleo hello:all --help 查看各自做什么。',
      ],
      [
        '参数写在了子命令名前面',
        HELLO_PROJECT,
        ['hello:sub', '--word', 'hi', 'pass'],
        'OPTION_BEFORE_SUBCOMMAND',
        '把子命令名 pass 挪到 hello:sub 后面、参数前面：pnpm ruleo ',
      ],
      [
        '原样转发的命令前面写了 --patch',
        PLUGIN(
          `commands: { go: { description: 'x', passthrough: true, args: { positionals: [{ name: 'args', description: 'a', variadic: true }] }, run: run(() => ({ ok: true })) } }`,
        ),
        ['--patch', 'go'],
        'PASSTHROUGH_GLOBAL_FLAG',
        '去掉 --patch：go 把参数原样转给别的工具，ruleo 给不出改法。',
      ],
      [
        '子命令不存在',
        HELLO_PROJECT,
        ['hello:sub', 'ecoh'],
        'UNKNOWN_SUBCOMMAND',
        'hello:sub 没有 ecoh 这个子命令，你是不是想写 echo：可以写 echo、pass，运行 pnpm ruleo hello:sub --help 查看各自做什么。',
      ],
      [
        '没写子命令，也没有默认的',
        PLUGIN(
          `commands: { go: { description: 'x', subcommands: { a: { description: 'a', run: run(() => ({ ok: true })) } } } }`,
        ),
        ['go'],
        'MISSING_SUBCOMMAND',
        'go 后面要写子命令：pnpm ruleo go <子命令>，可以写 a；运行 pnpm ruleo go --help 查看各自做什么。',
      ],
      [
        '用了别的子命令的参数',
        HELLO_PROJECT,
        ['hello:sub', 'pass', '--word', 'hi'],
        'UNKNOWN_OPTION',
        'hello:sub pass 没有 --word 这个参数（它是 hello:sub echo 的参数）：运行 pnpm ruleo hello:sub pass --help 查看用法。',
      ],
      [
        '命令的参数写在了命令名前面',
        HELLO_PROJECT,
        ['--from', 'me', 'hello:greet', 'a'],
        'OPTION_BEFORE_COMMAND',
        '把 --from 写到命令名后面：pnpm ruleo <命令> --from',
      ],
      [
        '全局参数写错',
        HELLO_PROJECT,
        ['--jsno', 'check'],
        'OPTION_BEFORE_COMMAND',
        '没有 --jsno 这个全局参数，你是不是想写 --json',
      ],
      [
        '参数名写错',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--form', 'me'],
        'UNKNOWN_OPTION',
        'hello:greet 没有 --form 这个参数，你是不是想写 --from：运行 pnpm ruleo hello:greet --help 查看用法。',
      ],
      [
        '缺少必填参数',
        HELLO_PROJECT,
        ['hello:greet', 'a'],
        'MISSING_OPTION',
        '缺少参数 --from：pnpm ruleo hello:greet --from <值>（谁说的）。',
      ],
      [
        '缺少必填的位置参数',
        HELLO_PROJECT,
        ['hello:greet', '--from', 'me'],
        'MISSING_ARGUMENT',
        '缺少位置参数 <who>：pnpm ruleo hello:greet <who>（跟谁打招呼）。',
      ],
      [
        '多了位置参数',
        HELLO_PROJECT,
        ['hello:context', 'b'],
        'UNEXPECTED_ARGUMENT',
        'hello:context 不接受「b」这样的位置参数',
      ],
      [
        '带值的参数缺值',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--from'],
        'MISSING_VALUE',
        '参数 --from 后面要写值：pnpm ruleo hello:greet --from <值>（谁说的）；值以 - 开头时写成 --from=值。',
      ],
      [
        '值被下一个参数顶掉',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--from', '--loud'],
        'MISSING_VALUE',
        '参数 --from 后面要写值',
      ],
      [
        '开关带了值',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--from', 'me', '--loud=yes'],
        'UNEXPECTED_VALUE',
        '参数 --loud 是开关，不带值：直接写 --loud',
      ],
      [
        '全局参数带了值',
        HELLO_PROJECT,
        ['check', '--patch=1'],
        'UNEXPECTED_VALUE',
        '参数 --patch 是开关，不带值',
      ],
      [
        '带值的参数写成 --no-',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--no-from'],
        'UNKNOWN_OPTION',
        '参数 --from 不是开关，不能写成 --no-from',
      ],
      [
        '数字写的不是数字',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--from', 'me', '--times', 'two'],
        'INVALID_NUMBER',
        '参数 --times 要写数字，现在是「two」',
      ],
      [
        '不在可选值里',
        HELLO_PROJECT,
        ['hello:greet', 'a', '--from', 'me', '--tone', 'wram'],
        'INVALID_CHOICE',
        '参数 --tone 只能是 warm、cold，现在是「wram」，你是不是想写 warm',
      ],
      [
        '配置没有默认导出',
        { 'ruleo.config.ts': `export const config = {}` },
        ['--help'],
        'CONFIG_INVALID',
        '要默认导出配置',
      ],
      [
        '配置文件加载失败',
        { 'ruleo.config.ts': `throw new Error('配置里抛错')` },
        ['--help'],
        'CONFIG_LOAD_FAILED',
        '里的错误后重试：配置里抛错',
      ],
      [
        '配置导出的是 Promise',
        { 'ruleo.config.ts': `export default (async () => ({ plugins: [] }))()` },
        ['--help'],
        'CONFIG_INVALID',
        '要默认导出配置',
      ],
      [
        '配置导出的是数组',
        { 'ruleo.config.ts': `export default [{ name: 'p', apiVersion: 1 }]` },
        ['--help'],
        'CONFIG_INVALID',
        '要默认导出配置',
      ],
      [
        '配置里写了不认识的键',
        { 'ruleo.config.ts': `export default { plugin: [] }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 plugin 改成 plugins、template、scriptInfo 或 generate：ruleo.config.ts 只认这四个键。',
      ],
      [
        'scriptInfo 里的说明不是字符串',
        {
          'ruleo.config.ts': `export default { scriptInfo: { common: { dev: { text: '启动' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        "的 scriptInfo.common['dev'] 要写成字符串：脚本的说明。",
      ],
      [
        'scriptInfo 里写了 common、packages 以外的键',
        { 'ruleo.config.ts': `export default { scriptInfo: { package: { web: {} } } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 scriptInfo.package 改成 common 或 packages：scriptInfo 只认这两个键。',
      ],
      [
        'scriptInfo.packages 里的值不是对象',
        { 'ruleo.config.ts': `export default { scriptInfo: { packages: { web: 'x' } } }` },
        ['--help'],
        'CONFIG_INVALID',
        "的 scriptInfo.packages['web'] 要写成对象，键是脚本名、值是说明：{ dev: '启动开发服务器' }。",
      ],
      [
        'template 没写模板名',
        { 'ruleo.config.ts': `export default { template: { source: './templates' } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 template.name 要写成非空的字符串：模板名，模板仓库的 templates/ 下的目录名。',
      ],
      [
        'template 里写了不认识的键',
        { 'ruleo.config.ts': `export default { template: { name: 'app', layers: [] } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 template.layers 改成 name、source、ref、commit 中的一个：template 只认这几个键。',
      ],
      [
        'generate 里写了 source、ref 以外的键',
        { 'ruleo.config.ts': `export default { generate: { src: './templates' } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.src 改成 source、ref 或 names：generate 只认这三个键。',
      ],
      [
        'generate 不是对象',
        { 'ruleo.config.ts': `export default { generate: './templates' }` },
        ['--help'],
        'CONFIG_INVALID',
        "的 generate 要写成对象：{ source: '模板仓库的 git 地址或本地目录', ref: 'main' }。",
      ],
      [
        'generate.source 不是字符串',
        { 'ruleo.config.ts': `export default { generate: { source: 1 } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.source 要写成非空的字符串：模板仓库的 git 地址或本地目录。',
      ],
      [
        'generate.ref 是空字符串',
        { 'ruleo.config.ts': `export default { generate: { source: './t', ref: ' ' } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.ref 要写成非空的字符串：分支、tag 或 commit。',
      ],
      [
        'generate.names 不是对象',
        { 'ruleo.config.ts': `export default { generate: { names: [] } }` },
        ['--help'],
        'CONFIG_INVALID',
        "的 generate.names 要写成对象，键是生成器名：{ component: { pattern: '[A-Z][A-Za-z0-9]*', description: '组件名，大驼峰' } }。",
      ],
      [
        'generate.names 里有空的键',
        {
          'ruleo.config.ts': `export default { generate: { names: { '': { pattern: 'a', description: 'b' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names 里空的键换成生成器名，如 component：键是 ruleo generate 的生成器名。',
      ],
      [
        'generate.names 里的规则不是对象',
        { 'ruleo.config.ts': `export default { generate: { names: { page: '[a-z]+' } } }` },
        ['--help'],
        'CONFIG_INVALID',
        "的 generate.names.page 要写成对象：{ pattern: '[A-Z][A-Za-z0-9]*', description: '组件名，大驼峰', example: 'UserCard' }。",
      ],
      [
        '名字规则里多余的键',
        {
          'ruleo.config.ts': `export default { generate: { names: { page: { pattern: 'a', description: 'b', regex: 'c' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.regex 改成 pattern、description、example 中的一个：名字规则只认这几个键。',
      ],
      [
        '名字规则缺 pattern',
        {
          'ruleo.config.ts': `export default { generate: { names: { page: { description: 'b' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.pattern 要写成非空的字符串：正则，对整个名字匹配，如 [A-Z][A-Za-z0-9]*。',
      ],
      [
        '名字规则缺 description',
        { 'ruleo.config.ts': `export default { generate: { names: { page: { pattern: 'a' } } } }` },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.description 要写成非空的字符串：名字怎么写，报错和生成器列表里给人和 agent 看。',
      ],
      [
        '名字规则的 description 是空字符串',
        {
          'ruleo.config.ts': `export default { generate: { names: { page: { pattern: 'a', description: ' ' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.description 要写成非空的字符串',
      ],
      [
        '名字规则的 pattern 按 u 模式不是合法的正则（不带 u 时 a{ 是合法的）',
        {
          'ruleo.config.ts': `export default { generate: { names: { page: { pattern: 'a{', description: 'b' } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.pattern：它不是合法的正则（按 u 模式解析）。',
      ],
      [
        '名字规则的 example 不是字符串',
        {
          'ruleo.config.ts': `export default { generate: { names: { page: { pattern: 'a', description: 'b', example: 1 } } } }`,
        },
        ['--help'],
        'CONFIG_INVALID',
        '的 generate.names.page.example 要写成非空的字符串：一个符合规则的名字，生成器的用法照着它写。',
      ],
      [
        'plugins 里放的不是插件',
        { 'ruleo.config.ts': `export default { plugins: [() => {}] }` },
        ['--help'],
        'CONFIG_INVALID',
        'plugins[0] 不是插件',
      ],
      [
        '两个同名的插件',
        {
          'ruleo.config.ts': `export default { plugins: [{ name: 'p', apiVersion: 1 }, { name: 'p', apiVersion: 1 }] }`,
        },
        ['--help'],
        'PLUGIN_DUPLICATE',
        'ruleo.config.ts 里有两个名为「p」的插件，去掉重复的一个。',
      ],
      [
        '和内置插件重名',
        { 'ruleo.config.ts': `export default { plugins: [{ name: 'check', apiVersion: 1 }] }` },
        ['--help'],
        'PLUGIN_DUPLICATE',
        '给 ruleo.config.ts 里名为「check」的插件换个名字：ruleo 的内置插件已经用了这个名字。',
      ],
      [
        '插件 API 版本不兼容',
        { 'ruleo.config.ts': `export default { plugins: [{ name: 'old', apiVersion: 0 }] }` },
        ['--help'],
        'PLUGIN_API_VERSION',
        '插件「old」按插件 API 0 编写，本版 @ruleo/cli 只支持 1：把插件升级到适用于插件 API 1 的版本。',
      ],
      [
        '和内置命令重名',
        PLUGIN(`commands: { check: { description: 'x', run } }`),
        ['--help'],
        'COMMAND_CONFLICT',
        '给插件「p」的命令 check 换个名字：ruleo 的内置命令已经叫这个名字。',
      ],
      [
        '和内置命令的别名重名',
        PLUGIN(`commands: { r: { description: 'x', run } }`),
        ['--help'],
        'COMMAND_CONFLICT',
        '给插件「p」的命令 r 换个名字：ruleo 的内置命令 run 用了 r 作别名。',
      ],
      [
        '别名和内置命令重名',
        PLUGIN(`commands: { go: { description: 'x', aliases: ['check'], run } }`),
        ['--help'],
        'COMMAND_CONFLICT',
        '给插件「p」的命令 go 的别名 check 换一个：ruleo 的内置命令已经叫这个名字。',
      ],
      [
        '往不存在的命令里加子命令',
        PLUGIN(
          `subcommands: { chekc: { a: { description: 'x', run: run(() => ({ ok: true })) } } }`,
        ),
        ['--help'],
        'SUBCOMMAND_TARGET_INVALID',
        '插件「p」往 chekc 里加了子命令，但没有 chekc 这个命令',
      ],
      [
        '往每次只执行一条的命令里加子命令',
        PLUGIN(`subcommands: { ai: { a: { description: 'x', run: run(() => ({ ok: true })) } } }`),
        ['--help'],
        'SUBCOMMAND_TARGET_INVALID',
        '插件「p」往 ai 里加了子命令，但 ai 不收别的插件加的子命令',
      ],
      [
        '和内置的子命令重名',
        PLUGIN(
          `subcommands: { check: { lint: { description: 'x', run: run(() => ({ ok: true })) } } }`,
        ),
        ['--help'],
        'SUBCOMMAND_CONFLICT',
        '给插件「p」的子命令 check lint 换个名字：ruleo 的内置子命令已经叫这个名字。',
      ],
      [
        'run 抛出 UsageError 时原样输出，code 由插件定',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(() => { throw new UsageError('先运行 pnpm build。', { code: 'NO_DIST' }) }) } }`,
        ),
        ['go'],
        'NO_DIST',
        '先运行 pnpm build。',
      ],
      [
        'run 抛出的 UsageError 没写 code',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(() => { throw new UsageError('先运行 pnpm build。') }) } }`,
        ),
        ['go'],
        'PLUGIN_USAGE',
        '先运行 pnpm build。',
      ],
      [
        'run 指向的模块加载不了',
        PLUGIN(`commands: { go: { description: 'x', run: () => import('./missing.ts') } }`),
        ['go'],
        'PLUGIN_LOAD_FAILED',
        '插件「p」的 go 出错了，修复插件或从 ruleo.config.ts 里去掉它：Cannot find module',
      ],
      [
        '内核服务报的错原样输出，不算插件出错',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(async ({ workspace }) => ({ ok: true, data: await workspace.affected() })) } }`,
        ),
        ['go'],
        'AFFECTED_NOT_GIT',
        '在有提交的 git 仓库里才能算出这次改动了什么',
      ],
      [
        'run 抛出别的异常算插件出错',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(() => { throw new Error('炸了') }) } }`,
        ),
        ['go'],
        'PLUGIN_CRASHED',
        '插件「p」的 go 出错了，修复插件或从 ruleo.config.ts 里去掉它：炸了',
      ],
      [
        '模块没有导出 run',
        PLUGIN(`commands: { go: { description: 'x', run: async () => ({}) } }`),
        ['go'],
        'PLUGIN_INVALID_MODULE',
        '插件「p」的 go 加载的模块要导出 run(context) 函数',
      ],
      [
        'run 没有返回结果',
        PLUGIN(`commands: { go: { description: 'x', run: run(() => undefined) } }`),
        ['go'],
        'PLUGIN_INVALID_RESULT',
        '插件「p」的 go 返回值不对，返回的不是对象：run 要返回 { ok, issues?, data?, text?, patch?, exitCode? }。',
      ],
      [
        'exitCode 不是 0–255 的整数',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(() => ({ ok: true, exitCode: 256 })) } }`,
        ),
        ['go'],
        'PLUGIN_INVALID_RESULT',
        '插件「p」的 go 返回值不对，exitCode 要是 0–255 的整数',
      ],
      [
        'issues 的形状不对',
        PLUGIN(
          `commands: { go: { description: 'x', run: run(() => ({ ok: false, issues: ['x'] })) } }`,
        ),
        ['go'],
        'PLUGIN_INVALID_RESULT',
        'issues[0].message 要是字符串',
      ],
      [
        // 测试里的环境变量是空的，pnpm、npm 都找不到：报最后问的那个
        '查不到 ruleo 的最新版本',
        HELLO_PROJECT,
        ['self-update', '--check'],
        'UPDATE_QUERY_FAILED',
        '运行 npm view @ruleo/cli dist-tags.latest 看看网络和源对不对：查不到最新版本。',
      ],
    ] as const
  ).map(([name, files, argv, code, message]) => ({ name, files, argv, code, message }))

  it.each(CASES)('$name', async ({ files, argv, code, message }) => {
    const cwd = project(files)
    const text = await runCli([...argv], { cwd })
    expect(text.exitCode).toBe(2)
    expect(text.stdout).toBe('')
    expect(text.stderr.split('\n', 1)[0]).toContain(message)

    const json = await runJson(cwd, ...argv)
    expect(json.exitCode).toBe(2)
    expect(json).toMatchObject({ ok: false, error: { code } })
    expect(json.error?.message).toContain(message)
  })

  /** 不在上面的表里的 code，在哪个文件里按它断言（进程外壳才报的、要 git 仓库的、只有直接调用才走得到的） */
  const TESTED_ELSEWHERE: Partial<Record<ErrorCode, string>> = {
    CWD_NOT_FOUND: 'cli.test.ts',
    AFFECTED_NO_BASE: 'affected.test.ts',
    WORKSPACE_INVALID: 'workspace.test.ts',
    PLUGIN_INVALID: 'registry.test.ts',
    PLUGIN_UNFINISHED: 'process.test.ts',
    UNCAUGHT: 'process.test.ts',
    INTERNAL: 'output.test.ts',
  }

  it('内核的每个 code 都有按它断言的用例', () => {
    const inTable = new Set<string>(CASES.map(({ code }) => code))
    const codes = Object.keys(ERROR_KINDS) as ErrorCode[]
    const elsewhere = codes.filter((code) => !inTable.has(code))
    expect(
      elsewhere.filter((code) => TESTED_ELSEWHERE[code] === undefined),
      '给这几个 code 在上面的 CASES 里各加一行；进程内走不到的，在别的测试文件里按 code 断言，再写进 TESTED_ELSEWHERE',
    ).toEqual([])
    const missing = elsewhere.filter(
      (code) =>
        !readFileSync(
          path.join(import.meta.dirname, TESTED_ELSEWHERE[code] ?? ''),
          'utf8',
        ).includes(`'${code}'`),
    )
    expect(missing, 'TESTED_ELSEWHERE 写的文件里没有按这几个 code 断言').toEqual([])
    expect(
      Object.keys(TESTED_ELSEWHERE).filter((code) => inTable.has(code)),
      '这几个 code 已经在 CASES 里：从 TESTED_ELSEWHERE 里去掉',
    ).toEqual([])
  })

  it('当前目录已经被删除', async () => {
    const cwd = path.join(project({}), 'removed')
    const { exitCode, stderr } = await runCli(['--help'], { cwd })
    expect({ exitCode, stderr }).toEqual({
      exitCode: 2,
      stderr: '换到一个存在的目录再运行：当前目录已经被删除或改名了。\n',
    })
    expect(await runJson(cwd, '--help')).toMatchObject({ error: { code: 'CWD_NOT_FOUND' } })
  })

  it('一次执行几条时，--debug 也带上出错那一条的原因和堆栈', async () => {
    const cwd = project(
      PLUGIN(
        `subcommands: { check: { boom: { description: 'x', run: run(() => { throw new Error('炸了') }) } } }`,
      ),
    )
    const quiet = await runCli(['check', 'boom'], { cwd })
    expect(quiet.stdout).not.toContain('    at ')
    for (const options of [
      { argv: ['check', 'boom', '--debug'], env: {} },
      { argv: ['check', 'boom'], env: { RULEO_DEBUG: '1' } },
    ]) {
      const { stdout } = await runCli(options.argv, { cwd, env: options.env })
      expect(stdout).toContain('原因：\n  Error: 炸了\n      at ')
    }
  })

  it('data 不能转成 JSON 时只算那一条出错，别的结果照常给出', async () => {
    const cwd = project(
      PLUGIN(
        `commands: { all: { description: 'x', multiple: true, subcommands: {
          big: { description: 'x', run: run(() => ({ ok: true, data: 1n })) },
          good: { description: 'x', run: run(() => ({ ok: true })) },
        } } }`,
      ),
    )
    const { exitCode, items } = await runJson(cwd, 'all')
    expect(exitCode).toBe(2)
    expect(items).toMatchObject([
      {
        name: 'all big',
        error: {
          code: 'PLUGIN_INVALID_RESULT',
          message: expect.stringContaining(
            '的 all big 返回值不对，data 不能转成 JSON（Do not know how to serialize a BigInt）',
          ) as string,
        },
      },
      { name: 'all good', status: 'ok' },
    ])
    // 文字输出用不到 data
    const text = await runCli(['all'], { cwd })
    expect(text.exitCode).toBe(0)
  })

  it('内置插件出错时不让人从 ruleo.config.ts 里去掉它：它不在那里', async () => {
    const crash = (): Promise<unknown> =>
      Promise.resolve({
        run: () => {
          throw new Error('炸了')
        },
      })
    const builtin = {
      name: 'builtin',
      apiVersion: 1,
      commands: {
        go: { description: 'x', run: crash },
        all: {
          description: 'x',
          multiple: true as const,
          subcommands: { one: { description: 'x', run: () => Promise.reject(new Error('炸了')) } },
        },
      },
    }
    const { commands } = createRegistry([], [builtin])
    const go = commands.get('go')
    const one = commands.get('all')?.subcommands?.get('one')
    for (const runnable of [go, one]) {
      const error = await failureOf(
        invoke(
          runnable as Runnable,
          { mode: {} } as never,
          createTrace(false, () => {}),
          {
            canSetExitCode: false,
          },
        ),
      )
      const { message } = error as CliError
      expect(message).toMatch(/^升级 @ruleo\/cli 后重试/u)
      expect(message).toContain('炸了')
      expect(message).not.toContain('ruleo.config.ts')
    }
  })

  it('--debug 时带上一路的原因和堆栈', async () => {
    const cwd = project(
      PLUGIN(`commands: { go: { description: 'x', run: run(() => { throw new Error('炸了') }) } }`),
    )
    const quiet = await runCli(['go'], { cwd })
    // 第二行是该找谁，没有堆栈
    expect(quiet.stderr.trimEnd().split('\n')).toEqual([
      expect.stringContaining('炸了'),
      '这是插件「p」出的错，请联系它的维护者。',
    ])
    const debug = await runCli(['go', '--debug'], { cwd })
    expect(debug.stderr).toContain('原因：\nError: 炸了\n    at ')
  })
})
