/**
 * 项目模板有更新的提示：什么时候查、什么时候说。在进程内走完整的流程，后台检查换成记一笔；
 * 真实地查一个仓库在 test/create/check.test.ts 里测。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { styleText, stripVTControlCharacters } from 'node:util'
import { existsSync, realpathSync, readFileSync } from 'node:fs'

import type { Io } from '../../src/core/io.ts'
import type { TemplateConfig, GenerateConfig } from '../../src/index.ts'

import { run } from '../../src/main.ts'
import { fakeTerminal } from '../terminal.ts'
import { write, project, useHome, HELLO_PROJECT } from '../helpers.ts'

const SOURCE = 'https://github.com/acme/templates.git'
const OLD = 'a'.repeat(40)
const NEW = 'b'.repeat(40)
const TEMPLATE: TemplateConfig = { name: 'vue-app', source: SOURCE, ref: 'main', commit: OLD }
const KEY = `${SOURCE}#main@${OLD}`
const COMPARE_URL = 'https://github.com/acme/templates/compare/v1.0.0...v1.1.0'
const FOUND = {
  at: new Date().toISOString(),
  from: { commit: OLD, name: 'v1.0.0' },
  to: { commit: NEW, name: 'v1.1.0' },
  compareUrl: COMPARE_URL,
}

/** 运行时拼出来的，源码里不出现完整的样子，免得本仓库自己的 secrets 检查拦下这个测试文件 */
const WITH_PASSWORD = `https://${['user', 'secret'].join(':')}@example.com/a.git`

const HOUR = 60 * 60 * 1000
const ago = (milliseconds: number): string => new Date(Date.now() - milliseconds).toISOString()

const home = useHome()
const stateFile = (): string => path.join(home.current, '.ruleo/update/template-state.json')

/** 一个项目：`HELLO_PROJECT` 的插件，加上 template 和 generate */
function app(template: TemplateConfig | undefined = TEMPLATE, generate?: GenerateConfig): string {
  const files = HELLO_PROJECT as Record<string, unknown>
  const config = String(files['ruleo.config.ts']).replace(
    /export default (?:defineConfig\()?\{/u,
    (start) =>
      `${start}\n  ...${JSON.stringify({ ...(template && { template }), ...(generate && { generate }) })},`,
  )
  return realpathSync(project({ ...HELLO_PROJECT, 'ruleo.config.ts': config }))
}

interface Options {
  cwd?: string
  /** template-state.json 和 template-latest.json 的内容 */
  state?: object | string
  latest?: object
  argv?: string[]
  io?: Partial<Io>
}

async function ruleo({ cwd = app(), state, latest, argv, io }: Options = {}) {
  const files = { 'template-state': state, 'template-latest': latest }
  for (const [name, content] of Object.entries(files)) {
    if (content === undefined) continue
    const text = typeof content === 'string' ? content : JSON.stringify(content)
    write(home.current, `.ruleo/update/${name}.json`, text)
  }
  const output = { stdout: '', stderr: '' }
  const checks: string[][] = []
  const exitCode = await run(argv ?? ['hello:sub', 'pass'], {
    cwd,
    env: {},
    // 源码：ruleo 自己的新版本不提示，这里只看模板的
    self: { node: process.execPath, script: '/ruleo/src/bin.ts' },
    terminal: fakeTerminal(100).terminal,
    stdoutIsTTY: false,
    stderrTerminal: { columns: 100, rows: 24 },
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

const CHECK = [['upgrade-template', '--check', '--source', SOURCE, '--from', OLD, '--ref', 'main']]
const AVAILABLE = `
   ╭─────────────────────────────────────────────────────────────────────────╮
   │                                                                         │
   │                  模板 vue-app 有更新！v1.0.0 → v1.1.0                   │
   │   改了什么：${COMPARE_URL}   │
   │                 升级请运行：pnpm ruleo upgrade-template                 │
   │                                                                         │
   ╰─────────────────────────────────────────────────────────────────────────╯

`

describe('什么时候查', () => {
  it('第一次运行：在后台查，记下时间，什么都不说；一天内不再查', async () => {
    const cwd = app()
    const { stderr, checks } = await ruleo({ cwd })
    expect({ stderr, checks }).toEqual({ stderr: '', checks: CHECK })
    const second = await ruleo({ cwd })
    expect(second.checks).toEqual([])
  })

  it.each([
    ['23 小时前查过：不查', ago(23 * HOUR), []],
    ['25 小时前查过：再查', ago(25 * HOUR), CHECK],
    ['记下的时间比现在还晚：再查', ago(-HOUR), CHECK],
  ])('%s', async (_, time, expected) => {
    const { checks } = await ruleo({ state: { checked: { [KEY]: time } } })
    expect(checks).toEqual(expected)
  })

  it('升级以后提交变了：马上再查，不等一天', async () => {
    const { checks } = await ruleo({
      state: { checked: { [KEY]: ago(HOUR) } },
      cwd: app({ ...TEMPLATE, commit: NEW }),
    })
    expect(checks).toHaveLength(1)
    expect(checks[0]).toContain(NEW)
  })

  it('配了 generate.source：查它，和 upgrade-template 用的是同一个', async () => {
    const source = 'https://github.com/acme/other.git'
    const { checks } = await ruleo({ cwd: app(TEMPLATE, { source }) })
    expect(checks).toEqual([['upgrade-template', '--check', '--source', source, '--from', OLD]])
  })

  it('仓库是本机的相对路径：后台进程从家目录起，换成绝对路径', async () => {
    const cwd = app({ ...TEMPLATE, source: './packages' })
    write(cwd, 'packages/.keep', '')
    const { checks } = await ruleo({ cwd })
    expect(checks[0]).toContain(path.join(cwd, 'packages'))
  })

  it.each<[string, TemplateConfig | undefined]>([
    ['项目不是用模板创建的', undefined],
    ['没记下提交', { name: 'a', source: SOURCE }],
    ['没记下仓库', { name: 'a', commit: OLD }],
    ['地址里带着密码', { ...TEMPLATE, source: WITH_PASSWORD }],
    ['地址里带着 token', { ...TEMPLATE, source: 'https://secret@example.com/a.git' }],
  ])('%s：不查，也不往家目录写状态', async (_, template) => {
    const cwd = template === undefined ? project(HELLO_PROJECT) : app(template)
    const { checks, stderr } = await ruleo({ cwd })
    expect({ checks, stderr }).toEqual({ checks: [], stderr: '' })
    expect(existsSync(stateFile())).toBe(false)
  })

  it('状态写不进去：不查也不提示，不影响命令', async () => {
    write(home.current, '.ruleo', '')
    const { exitCode, stderr, checks } = await ruleo()
    expect({ exitCode, stderr, checks }).toEqual({ exitCode: 0, stderr: '', checks: [] })
  })

  it('状态文件坏了：当成第一次运行', async () => {
    const { exitCode, checks } = await ruleo({ state: '{ 坏的' })
    expect({ exitCode, checks }).toEqual({ exitCode: 0, checks: CHECK })
  })
})

describe('有更新', () => {
  const state = { checked: { [KEY]: ago(HOUR) } }
  const latest = { [KEY]: FOUND }

  it('给出两个版本、对比的链接和升级的命令；写到 stderr，一天只提示一次', async () => {
    const cwd = app()
    const first = await ruleo({ cwd, state, latest })
    expect(first).toMatchObject({ exitCode: 0, stdout: '✓ hello:sub pass（hello）\n', checks: [] })
    expect(first.stderr).toBe(AVAILABLE)
    const second = await ruleo({ cwd })
    expect(second.stderr).toBe('')
  })

  it('每个项目各提示一次', async () => {
    await ruleo({ state, latest })
    const { stderr } = await ruleo()
    expect(stderr).toBe(AVAILABLE)
  })

  it('上次提示是一天以前：再提示；过期的记录不留', async () => {
    const cwd = app()
    const { stderr } = await ruleo({
      cwd,
      latest,
      state: { ...state, notified: { [cwd]: ago(25 * HOUR), '/删掉的项目': ago(48 * HOUR) } },
    })
    expect(stderr).toBe(AVAILABLE)
    const { notified } = JSON.parse(readFileSync(stateFile(), 'utf8')) as { notified: object }
    expect(Object.keys(notified)).toEqual([cwd])
  })

  it('已经升级了（或拉到了同事的升级）：旧的结果不再提示', async () => {
    const { stderr } = await ruleo({ state, latest, cwd: app({ ...TEMPLATE, commit: NEW }) })
    expect(stderr).toBe('')
  })

  it('查到的就是现在的提交：不提示', async () => {
    const { stderr } = await ruleo({
      state,
      latest: { [KEY]: { ...FOUND, to: { commit: OLD, name: 'v1.0.0' } } },
    })
    expect(stderr).toBe('')
  })

  it('配置里手写了缩短的提交号，已经是最新的：不提示', async () => {
    const version = { commit: OLD, name: 'v1.0.0' }
    const { stderr } = await ruleo({
      cwd: app({ ...TEMPLATE, commit: 'aaaaaaa' }),
      latest: { [`${SOURCE}#main@aaaaaaa`]: { ...FOUND, from: version, to: version } },
    })
    expect(stderr).toBe('')
  })

  it('给不出对比的链接：只有版本和命令', async () => {
    const { compareUrl: _, ...found } = FOUND
    const { stderr } = await ruleo({ state, latest: { [KEY]: found } })
    expect(stderr).toContain('v1.0.0 → v1.1.0')
    expect(stderr).not.toContain('改了什么')
  })

  it('全局安装的 ruleo：命令前面没有 pnpm', async () => {
    const { stderr } = await ruleo({ state, latest, io: { command: 'ruleo' } })
    expect(stderr).toContain('升级请运行：ruleo upgrade-template ')
  })

  it('能上色时上色，颜色码不影响对齐', async () => {
    const { stderr } = await ruleo({ state, latest, io: { stdoutIsTTY: true } })
    expect(stripVTControlCharacters(stderr)).toBe(AVAILABLE)
    expect(stderr).toContain(styleText('green', 'v1.1.0', { validateStream: false }))
  })

  it.each<[string, Options]>([
    ['--json', { argv: ['hello:sub', 'pass', '--json'] }],
    ['agent', { io: { env: { CLAUDECODE: '1' } } }],
    ['CI', { io: { env: { CI: 'true' } } }],
    ['没有终端', { io: { terminal: undefined } }],
    ['NO_UPDATE_NOTIFIER', { io: { env: { NO_UPDATE_NOTIFIER: '1' } } }],
    ['不能起后台进程（测试）', { io: { background: undefined } }],
  ])('%s：不查也不提示', async (_, options) => {
    const { stderr, checks } = await ruleo({ latest, ...options })
    expect({ stderr, checks }).toEqual({ stderr: '', checks: [] })
  })

  it('ruleo 自己也有新版本：两个都提示', async () => {
    const directory = project({ 'package.json': { name: '@ruleo/cli', version: '1.2.0' } })
    write(home.current, '.ruleo/update/latest.json', JSON.stringify({ latest: '1.3.0' }))
    write(
      home.current,
      '.ruleo/update/state.json',
      JSON.stringify({ checkedAt: ago(HOUR), seen: '1.2.0' }),
    )
    const script = path.join(directory, 'dist/bin.mjs')
    const { stderr } = await ruleo({
      state,
      latest,
      io: { self: { node: process.execPath, script } },
    })
    expect(stderr).toContain('ruleo 有新版本！1.2.0 → 1.3.0')
    expect(stderr).toContain('模板 vue-app 有更新！v1.0.0 → v1.1.0')
  })
})
