/**
 * 新版本的提示和更新后的日志：什么时候查、什么时候说、对谁说。在进程内走完整的流程，
 * 后台检查换成记一笔；真实的安装和后台进程在 end-to-end.test.ts 里测。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { styleText, stripVTControlCharacters } from 'node:util'
import { mkdirSync, existsSync, renameSync, symlinkSync, readFileSync } from 'node:fs'

import type { Io } from '../../src/core/io.ts'

import { run } from '../../src/main.ts'
import { fakeTerminal } from '../terminal.ts'
import { write, project, useHome, HELLO_PROJECT } from '../helpers.ts'

const CHANGELOG = `# 更新日志

## [1.3.0](https://example.com) (2026-12-17)

### 新功能

- 三

## 1.2.1

- 二

## 1.2.0

- 一
`

const HOUR = 60 * 60 * 1000
const ago = (milliseconds: number): string => new Date(Date.now() - milliseconds).toISOString()

const home = useHome()
const stateFile = (): string => path.join(home.current, '.ruleo/update/state.json')
const readState = (): unknown => JSON.parse(readFileSync(stateFile(), 'utf8'))

/**
 * 一份装好的 ruleo，返回入口脚本的路径。`changelog` 是 false 时包里没有这个文件；
 * `at` 是包目录在临时目录里的位置，按它认是哪个包管理器装的
 */
function install(
  version: string,
  {
    changelog = CHANGELOG,
    entry = 'dist/bin.mjs',
    at = 'ruleo',
  }: { changelog?: string | false; entry?: string; at?: string } = {},
): string {
  const directory = project({
    [`${at}/package.json`]: { name: '@ruleo/cli', version },
    [`${at}/CHANGELOG.md`]: changelog === false ? undefined : changelog,
  })
  return path.join(directory, at, entry)
}

interface Options {
  /** 状态文件里的内容；latest 写进它自己的文件 */
  state?: Record<string, unknown> | string
  script?: string
  argv?: string[]
  cwd?: string
  io?: Partial<Io>
}

async function ruleo({ state, script = install('1.2.0'), argv, cwd, io }: Options = {}) {
  if (typeof state === 'string') write(home.current, '.ruleo/update/state.json', state)
  if (typeof state === 'object') {
    const { latest, ...rest } = state
    write(home.current, '.ruleo/update/state.json', JSON.stringify(rest))
    if (latest !== undefined) {
      write(home.current, '.ruleo/update/latest.json', JSON.stringify({ latest }))
    }
  }
  const output = { stdout: '', stderr: '' }
  const checks: string[][] = []
  const exitCode = await run(argv ?? ['hello:sub', 'pass'], {
    cwd: cwd ?? project(HELLO_PROJECT),
    env: {},
    self: { node: process.execPath, script },
    terminal: fakeTerminal(80).terminal,
    stdoutIsTTY: false,
    stderrTerminal: { columns: 80, rows: 24 },
    signal: new AbortController().signal,
    stdout: (text) => {
      output.stdout += text
    },
    stderr: (text) => {
      output.stderr += text
    },
    foreground: () => Promise.resolve(0),
    background: (parameters) => {
      checks.push(parameters)
    },
    ...io,
  })
  return { exitCode, ...output, checks }
}

const CHECK = [['self-update', '--check']]
const AVAILABLE = `
   ╭───────────────────────────────────╮
   │                                   │
   │   ruleo 有新版本！1.2.0 → 1.3.0   │
   │   更新请运行：ruleo self-update   │
   │                                   │
   ╰───────────────────────────────────╯

`

describe('什么时候查', () => {
  it('第一次运行：在后台查，记下时间和版本，什么都不说', async () => {
    const { stderr, checks } = await ruleo()
    expect({ stderr, checks }).toEqual({ stderr: '', checks: CHECK })
    expect(readState()).toEqual({ checkedAt: expect.any(String) as string, seen: '1.2.0' })
  })

  it.each([
    ['23 小时前查过：不查', ago(23 * HOUR), []],
    ['25 小时前查过：再查', ago(25 * HOUR), CHECK],
    ['记下的时间比现在还晚（改过系统时间）：再查', ago(-HOUR), CHECK],
    ['记下的时间读不出来：再查', '昨天', CHECK],
  ])('%s', async (_, checkedAt, expected) => {
    const { checks } = await ruleo({ state: { checkedAt, seen: '1.2.0' } })
    expect(checks).toEqual(expected)
  })

  it('不能起后台进程（测试里的 runCli 就是这样）：不查，也不往家目录写状态', async () => {
    const { checks, stderr } = await ruleo({ io: { background: undefined } })
    expect({ checks, stderr }).toEqual({ checks: [], stderr: '' })
    expect(existsSync(path.join(home.current, '.ruleo'))).toBe(false)
  })

  it('状态文件坏了：当成第一次运行', async () => {
    const { exitCode, stderr, checks } = await ruleo({ state: '{ 坏的' })
    expect({ exitCode, stderr, checks }).toEqual({ exitCode: 0, stderr: '', checks: CHECK })
  })

  it('状态写不进去：不查也不提示，不影响命令', async () => {
    // ~/.ruleo 是个文件，目录建不出来
    write(home.current, '.ruleo', '')
    const { exitCode, stderr, checks } = await ruleo()
    expect({ exitCode, stderr, checks }).toEqual({ exitCode: 0, stderr: '', checks: [] })
  })
})

describe('有新版本', () => {
  const state = { checkedAt: ago(HOUR), latest: '1.3.0', seen: '1.2.0' }

  it('提示在结果后面，写到 stderr；一天只提示一次', async () => {
    const first = await ruleo({ state })
    expect(first).toMatchObject({ exitCode: 0, stdout: '✓ hello:sub pass（hello）\n' })
    expect(first.stderr).toBe(AVAILABLE)
    const second = await ruleo()
    expect(second.stderr).toBe('')
  })

  it('上次提示是一天以前：再提示', async () => {
    const { stderr } = await ruleo({ state: { ...state, notifiedAt: ago(25 * HOUR) } })
    expect(stderr).toBe(AVAILABLE)
  })

  it.each([
    ['一样新', '1.2.0'],
    ['查到的更旧', '1.1.9'],
    ['预发布版本比正式版旧', '1.2.0-beta.1'],
  ])('%s：不提示', async (_, latest) => {
    const { stderr } = await ruleo({ state: { ...state, latest } })
    expect(stderr).toBe('')
  })

  it('按版本号比，不按文字比', async () => {
    const { stderr } = await ruleo({ state: { ...state, latest: '1.10.0' } })
    expect(stderr).toContain('1.2.0 → 1.10.0')
  })

  it('装在项目里：给出在哪个目录运行什么，从子目录运行也一样', async () => {
    const script = install('1.2.0')
    const cwd = project({ ...HELLO_PROJECT, 'packages/a/.keep': '' })
    mkdirSync(path.join(cwd, 'node_modules/@ruleo'), { recursive: true })
    symlinkSync(path.dirname(path.dirname(script)), path.join(cwd, 'node_modules/@ruleo/cli'))
    const { stderr } = await ruleo({
      state,
      script,
      cwd: path.join(cwd, 'packages/a'),
      io: { terminal: fakeTerminal(400).terminal },
    })
    expect(stderr).toContain(`   更新请在 ${cwd} 里运行：   │\n`)
    expect(stderr).toMatch(/│ +pnpm update @ruleo\/cli@1\.3\.0 +│\n/u)
  })

  it.each([
    ['npm', 'lib/node_modules/@ruleo/cli', 'npm install --global @ruleo/cli@1.3.0'],
    ['bun', '.bun/install/global/node_modules/@ruleo/cli', 'bun add --global @ruleo/cli@1.3.0'],
    ['Homebrew', 'Cellar/ruleo/1.2.0/libexec/lib/node_modules/@ruleo/cli', 'brew upgrade ruleo'],
    [
      'pnpm：self-update 会再确认',
      '.pnpm/@ruleo+cli@1.2.0/node_modules/@ruleo/cli',
      'ruleo self-update',
    ],
    ['认不出来：self-update 会去问 pnpm', 'tools/@ruleo/cli', 'ruleo self-update'],
  ])('全局安装，%s：给出同一个包管理器的命令', async (_, at, command) => {
    const { stderr } = await ruleo({ state, script: install('1.2.0', { at }) })
    expect(stderr).toContain(`更新请运行：${command}`)
  })

  it('在项目外面直接运行项目里装的那一份：仍然算装在项目里', async () => {
    const app = project({ 'package.json': { name: 'app', private: true } })
    const script = install('1.2.0', { at: '' })
    const store = path.join(app, 'node_modules/.pnpm/@ruleo+cli@1.2.0/node_modules/@ruleo')
    mkdirSync(store, { recursive: true })
    const directory = path.join(store, 'cli')
    renameSync(path.dirname(path.dirname(script)), directory)
    mkdirSync(path.join(app, 'node_modules/@ruleo'))
    symlinkSync(directory, path.join(app, 'node_modules/@ruleo/cli'))
    const { stderr } = await ruleo({
      state,
      script: path.join(directory, 'dist/bin.mjs'),
      io: { terminal: fakeTerminal(400).terminal },
    })
    expect(stderr).toContain(`更新请在 ${app} 里运行：`)
  })

  it('临时运行的（npx）：不查也不提示', async () => {
    const script = install('1.2.0', { at: '.npm/_npx/0123/node_modules/@ruleo/cli' })
    const { stderr, checks } = await ruleo({ state, script })
    expect({ stderr, checks }).toEqual({ stderr: '', checks: [] })
  })

  it('两行不一样宽时居中，和 pnpm 一样偏左', async () => {
    const { stderr } = await ruleo({ state: { ...state, latest: '10.10.10' } })
    expect(stderr).toContain('│   ruleo 有新版本！1.2.0 → 10.10.10   │\n')
    expect(stderr).toContain('│    更新请运行：ruleo self-update     │\n')
  })

  it('终端放不下框：只给文字，不画边框', async () => {
    const { stderr } = await ruleo({ state, io: { terminal: fakeTerminal(39).terminal } })
    expect(stderr).toBe('\nruleo 有新版本！1.2.0 → 1.3.0\n更新请运行：ruleo self-update\n')
    const fits = await ruleo({ state, io: { terminal: fakeTerminal(40).terminal } })
    expect(fits.stderr).toBe(AVAILABLE)
  })

  it('能上色时和 pnpm 一样上色，颜色码不影响对齐', async () => {
    const { stderr } = await ruleo({ state, io: { stdoutIsTTY: true } })
    expect(stripVTControlCharacters(stderr)).toBe(AVAILABLE)
    const paint = (color: 'green' | 'magenta' | 'red' | 'yellow', text: string): string =>
      styleText(color, text, { validateStream: false })
    expect(stderr).toContain(`${paint('red', '1.2.0')} → ${paint('green', '1.3.0')}`)
    expect(stderr).toContain(paint('magenta', 'ruleo self-update'))
    expect(stderr).toContain(paint('yellow', '│'))
  })

  it('命令只是读了一下现在的版本：照常提示', async () => {
    const cwd = project({
      'ruleo.config.ts': `
const run = async ({ updates }) => ({ ok: true, data: await updates.current() })
export default {
  plugins: [{ name: 'p', apiVersion: 1, commands: { version: { description: 'x', run: async () => ({ run }) } } }],
}
`,
    })
    const { exitCode, stderr } = await ruleo({ state, cwd, argv: ['version'] })
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: AVAILABLE })
  })

  it.each<[string, Options]>([
    ['--json', { argv: ['hello:sub', 'pass', '--json'] }],
    ['--patch', { argv: ['hello:sub', 'pass', '--patch'] }],
    ['没有终端（管道）', { io: { terminal: undefined } }],
    ['stderr 重定向到了文件', { io: { stderrTerminal: undefined } }],
    ['agent', { io: { env: { CLAUDECODE: '1' } } }],
    ['CI', { io: { env: { CI: 'true' } } }],
    ['NO_UPDATE_NOTIFIER', { io: { env: { NO_UPDATE_NOTIFIER: '1' } } }],
    ['直接运行源码', { script: install('1.2.0', { entry: 'src/bin.ts' }) }],
    ['命令自己就在说版本', { argv: ['changelog'] }],
    ['被中断了', { io: { signal: AbortSignal.abort() } }],
    ['不能起后台进程（测试）', { io: { background: undefined } }],
  ])('%s：不查也不提示', async (_, options) => {
    const { stderr, checks } = await ruleo({
      state: { latest: '1.3.0', seen: '1.2.0' },
      ...options,
    })
    expect(stderr).not.toContain('新版本')
    expect(checks).toEqual([])
  })
})

describe('更新以后', () => {
  const state = { checkedAt: ago(HOUR), latest: '1.3.0', seen: '1.2.0' }

  it('第一条命令后面给出从旧版本以来的全部日志，只给一次', async () => {
    const script = install('1.3.0')
    const { stderr } = await ruleo({ state, script })
    expect(stderr).toBe(
      '\nruleo 已更新：1.2.0 → 1.3.0\n\n1.3.0\n  新功能\n\n  - 三\n\n1.2.1\n  - 二\n',
    )
    expect(readState()).toMatchObject({ seen: '1.3.0' })
    const again = await ruleo({ script })
    expect(again.stderr).toBe('')
  })

  it('日志里有不合 semver 的标题（日期）：跳过它，别的照常给出', async () => {
    const changelog = `${CHANGELOG}\n## 2026.01.05\n\n- 很早以前\n`
    const { stderr } = await ruleo({ state, script: install('1.3.0', { changelog }) })
    expect(stderr).toContain('ruleo 已更新：1.2.0 → 1.3.0\n\n1.3.0\n')
    expect(stderr).toContain('1.2.1\n  - 二\n')
  })

  it('包里没有日志：只说更新到了哪个版本', async () => {
    const { stderr } = await ruleo({ state, script: install('1.3.0', { changelog: false }) })
    expect(stderr).toBe('\nruleo 已更新：1.2.0 → 1.3.0\n')
  })

  it('先由 agent 运行：不算看过，等人运行时再给', async () => {
    const script = install('1.3.0')
    const agent = { env: { CLAUDECODE: '1' } }
    await ruleo({ state, script, io: agent })
    await ruleo({ script, io: agent, argv: ['changelog', '--since', '1.2.0'] })
    expect(readState()).toMatchObject({ seen: '1.2.0' })
    const { stderr } = await ruleo({ script })
    expect(stderr).toContain('ruleo 已更新')
  })

  it('用过更新的版本以后再运行旧的（另一个项目里装的）：不算更新', async () => {
    const { stderr } = await ruleo({ state: { ...state, seen: '1.4.0' }, script: install('1.3.0') })
    expect(stderr).toBe('')
    expect(readState()).toMatchObject({ seen: '1.4.0' })
  })
})

describe('更新以后先运行 changelog', () => {
  /** 从 1.2.0 更新以后先运行它，再运行别的命令时 stderr 里有什么 */
  async function noticeAfter(argv: string[], script = install('1.3.0')): Promise<string> {
    await ruleo({ state: { checkedAt: ago(HOUR), seen: '1.2.0' }, script, argv })
    const { stderr } = await ruleo({ script })
    return stderr
  }

  it('只看了当前版本：中间的版本还没看过，下一条命令照常给出全部', async () => {
    await expect(noticeAfter(['changelog'])).resolves.toContain('1.2.1\n  - 二')
  })

  it('--since 写得比看过的新：中间有没看过的，不算看过', async () => {
    const stderr = await noticeAfter(['changelog', '--since', '1.2.1'])
    expect(stderr).toContain('ruleo 已更新：1.2.0 → 1.3.0')
  })

  it.each([
    ['有日志', CHANGELOG],
    ['包里没有日志', false as const],
  ])('从看过的版本看到现在（self-update 以后就是这样）：不再说一遍，%s', async (_, changelog) => {
    const script = install('1.3.0', { changelog })
    await expect(noticeAfter(['changelog', '--since', '1.2.0'], script)).resolves.toBe('')
  })
})

describe('changelog', () => {
  const textOf = async (script: string, ...argv: string[]): Promise<string> => {
    const { stdout } = await ruleo({ script, argv: ['changelog', ...argv] })
    return stdout.replace('✓ changelog（self-update）\n', '')
  }

  it('默认只给当前版本，--since 给之后的各个版本，不给比当前更新的', async () => {
    const script = install('1.2.1')
    await expect(textOf(script)).resolves.toBe('1.2.1\n  - 二\n')
    await expect(textOf(script, '--since', '1.1.0')).resolves.toBe(
      '1.2.1\n  - 二\n\n1.2.0\n  - 一\n',
    )
  })

  it('没有日志时说明', async () => {
    const script = install('1.2.2')
    await expect(textOf(script)).resolves.toBe('1.2.2 没有带更新日志。\n')
    await expect(textOf(script, '--since', '1.2.1')).resolves.toBe(
      '1.2.1 到 1.2.2 之间没有更新日志。\n',
    )
  })

  it('--since 不是版本号时报错', async () => {
    const { exitCode, stderr } = await ruleo({ argv: ['changelog', '--since', '1.2'] })
    expect(exitCode).toBe(2)
    expect(stderr).toContain('--since 写一个完整的版本号')
  })

  it('--json 给出结构', async () => {
    const { stdout } = await ruleo({ script: install('1.2.1'), argv: ['changelog', '--json'] })
    expect(JSON.parse(stdout)).toMatchObject({
      items: [{ data: { version: '1.2.1', notes: [{ version: '1.2.1', text: '1.2.1\n  - 二' }] } }],
    })
  })
})
