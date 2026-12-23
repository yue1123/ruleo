/**
 * 出错时提示该找谁，多半是 ruleo 自己的问题时记进 ~/.ruleo/bugs/（ruleo bug 用）。
 * 家目录指到临时目录（useHome），不会写到这台机器真的家目录里
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { it, vi, expect, describe } from 'vitest'
import { mkdirSync, symlinkSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'

import type { Io } from '../src/core/io.ts'
import type { NewBug } from '../src/core/services/bug-records.ts'

import { runCli } from '../src/testing.ts'
import { reportUncaught } from '../src/main.ts'
import { renderError } from '../src/core/output/error.ts'
import { CliError, cliError } from '../src/core/errors.ts'
import { project, useHome, HELLO_PROJECT } from './helpers.ts'
import { redact, readBugs, recordBug, bugsDirectory } from '../src/core/services/bug-records.ts'

const home = useHome()

const RULEO = '这多半是 ruleo 自己的问题：运行 pnpm ruleo bug 把它整理成 issue。'

describe('该找谁', () => {
  const builtin = { plugin: 'check', isBuiltin: true }
  const external = { plugin: 'deploy', isBuiltin: false }
  it.each([
    ['CliError 以外的异常', new Error('炸了'), { to: 'ruleo', command: 'pnpm ruleo bug' }],
    ['internal', cliError('INTERNAL', '炸了'), { to: 'ruleo', command: 'pnpm ruleo bug' }],
    [
      '内置插件运行时出错',
      cliError('PLUGIN_CRASHED', '炸了', { source: builtin }),
      { to: 'ruleo', command: 'pnpm ruleo bug' },
    ],
    [
      '外部插件运行时出错',
      cliError('PLUGIN_INVALID_RESULT', '炸了', { source: external }),
      { to: 'plugin', plugin: 'deploy' },
    ],
    [
      '外部插件里没接住的异常',
      cliError('UNCAUGHT', '炸了', { source: external }),
      { to: 'plugin', plugin: 'deploy' },
    ],
    ['注册时插件的声明写错', cliError('PLUGIN_INVALID', '炸了'), undefined],
    ['参数写错', cliError('UNKNOWN_OPTION', '炸了'), undefined],
    ['配置写错', cliError('CONFIG_INVALID', '炸了'), undefined],
    [
      '内置插件的 UsageError',
      new CliError('RUN_UNKNOWN_SCRIPT', 'usage', '炸了', { source: builtin }),
      undefined,
    ],
  ])('%s', (_, error, report) => {
    const json = JSON.parse(renderError(error, { json: true, debug: false }).stdout) as {
      error: Record<string, unknown>
    }
    expect(json.error.report).toEqual(report)

    const { stderr } = renderError(error, { json: false, debug: false })
    const lines = stderr.trimEnd().split('\n')
    if (report === undefined) expect(lines).toHaveLength(1)
    else if (report.to === 'ruleo') expect(lines.at(-1)).toBe(RULEO)
    else expect(lines.at(-1)).toBe('这是插件「deploy」出的错，请联系它的维护者。')
  })

  it('提示在文档链接前面，链接还是最后一行', () => {
    const error = cliError('UPDATE_QUERY_FAILED', '改法')
    const { stderr } = renderError(new CliError('X', 'internal', '改法', { docs: error.docs }), {
      json: false,
      debug: false,
      links: { homepage: 'https://d.example', issues: undefined },
    })
    expect(stderr).toBe(`改法\n${RULEO}\n文档：https://d.example/cli/reference#self-update\n`)
  })
})

/** 返回值的 ok 一读就抛错：内核检查返回值时撞上的不是 CliError，算 ruleo 自己出错 */
const BROKEN = {
  'ruleo.config.ts': `
const run = (handler) => async () => ({ run: handler })
export default { plugins: [{ name: 'p', apiVersion: 1, commands: {
  broken: { description: 'x', run: run(() => ({ get ok() { throw new Error('读 ok 时炸了', { cause: new Error('更深的原因') }) } })) },
  crash: { description: 'x', run: run(() => { throw new Error('插件自己炸了') }) },
} }] }
`,
}

describe('记进 ~/.ruleo/bugs/', () => {
  it('ruleo 自己的问题记一条：版本、环境、命令、code 和沿 cause 的完整堆栈', async () => {
    const cwd = project(BROKEN)
    const { exitCode, stderr } = await runCli(['broken'], { cwd })
    expect(exitCode).toBe(2)
    expect(stderr).toContain(RULEO)

    const [bug, ...rest] = readBugs()
    expect(rest).toEqual([])
    expect(bug).toMatchObject({
      version: expect.stringMatching(/^\d+\.\d+\.\d+/u),
      node: process.version,
      os: expect.stringContaining(process.platform),
      argv: ['broken'],
      code: 'INTERNAL',
      kind: 'internal',
      message: '读 ok 时炸了',
    })
    // 不加 --debug 也记全
    expect(bug?.stack).toContain('Error: 读 ok 时炸了\n    at ')
    expect(bug?.stack).toContain('原因：\nError: 更深的原因')
  })

  it('外部插件、使用者自己能改的错不记', async () => {
    const cwd = project({
      ...BROKEN,
      ...HELLO_PROJECT,
      'ruleo.config.ts': BROKEN['ruleo.config.ts'],
    })
    await runCli(['crash'], { cwd })
    await runCli(['nope'], { cwd })
    await runCli(['--json', 'crash'], { cwd })
    expect(readBugs()).toEqual([])
  })

  it('--json 里也提示，同样记下来', async () => {
    const { stdout } = await runCli(['--json', 'broken'], { cwd: project(BROKEN) })
    expect(JSON.parse(stdout)).toMatchObject({
      error: { code: 'INTERNAL', report: { to: 'ruleo', command: 'pnpm ruleo bug' } },
    })
    expect(readBugs()).toHaveLength(1)
  })

  it('没接住的异常：没有在跑的插件时算 ruleo 的，记下来', () => {
    const output: string[] = []
    const io = {
      cwd: home.current,
      env: {},
      self: { node: process.execPath, script: '' },
      stderr: (text: string) => {
        output.push(text)
      },
      stdout: (text: string) => {
        output.push(text)
      },
    } as unknown as Io
    expect(reportUncaught(new Error('定时器里炸了'), ['check'], io)).toBe(2)
    expect(output.join('')).toContain(RULEO)
    expect(readBugs()).toMatchObject([{ code: 'UNCAUGHT', argv: ['check'] }])
  })

  it('记不下来不影响报错和退出码', async () => {
    // ~/.ruleo/bugs 是个文件，建不了目录
    mkdirSync(path.join(home.current, '.ruleo'))
    writeFileSync(path.join(home.current, '.ruleo/bugs'), '')
    const { exitCode, stderr } = await runCli(['broken'], { cwd: project(BROKEN) })
    expect(exitCode).toBe(2)
    expect(stderr).toContain(RULEO)
  })

  it('只留最近 10 条，新的在前', () => {
    for (let index = 0; index < 12; index += 1) {
      recordBug(bug(`第 ${String(index)} 条`), new Date(Date.UTC(2026, 0, 1, 0, 0, index)))
    }
    const bugs = readBugs()
    expect(bugs.map((item) => item.message)).toEqual(
      Array.from({ length: 10 }, (_, index) => `第 ${String(11 - index)} 条`),
    )
    expect(readdirSync(bugsDirectory())).toHaveLength(10)
  })

  it('读不出来的文件跳过', () => {
    recordBug(bug('好的'))
    mkdirSync(bugsDirectory(), { recursive: true })
    writeFileSync(path.join(bugsDirectory(), '9999-broken.json'), '{')
    writeFileSync(path.join(bugsDirectory(), '9999-other.json'), '{"id": 1}')
    expect(readBugs().map((item) => item.message)).toEqual(['好的'])
  })
})

describe('脱敏', () => {
  // 拼接着写：完整的假密钥过不了提交前的密钥检查
  const token = `ghp_${'a1'.repeat(18)}`

  it('家目录换成 ~，只换整段路径', () => {
    const directory = homedir()
    expect(redact(`at ${directory}/project/x.ts:1:2`)).toBe('at ~/project/x.ts:1:2')
    expect(redact(`cwd ${directory}`)).toBe('cwd ~')
    expect(redact(`${directory}x/y`)).toBe(`${directory}x/y`)
  })

  it('家目录是符号链接时，真实路径也换成 ~', () => {
    const real = path.join(realpathSync(home.current), 'real-home')
    const link = path.join(home.current, 'link-home')
    mkdirSync(real)
    symlinkSync(real, link)
    vi.stubEnv('HOME', link)
    expect(redact(`at ${real}/x.ts:1:2 cwd ${link}/y`)).toBe('at ~/x.ts:1:2 cwd ~/y')
  })

  it('网址里的用户名和密码去掉', () => {
    // 拼接着写，同上；密码放进变量，lint 才不会把它合回一个字面量
    const password = ['s3', 'cret'].join('')
    const withPassword = `https://me:${password}@git.example.com/a.git`
    expect(redact(`clone ${withPassword} failed`)).toBe(
      'clone https://git.example.com/a.git failed',
    )
    expect(redact(`https://${token}@github.com/o/r`)).toBe('https://github.com/o/r')
  })

  it('格式明确的密钥换成种类', () => {
    expect(redact(`token=${token} 后面`)).toBe('token=[去掉的密钥：GitHub token] 后面')
  })

  it('记下的每个字段都脱敏', () => {
    recordBug({
      ...bug(`读 ${homedir()}/a 失败`),
      argv: ['ai', 'init', `https://u:${token}@git.example.com/t.git`],
      stack: `Error\n    at ${homedir()}/a.ts:1:1`,
    })
    const [saved] = readBugs()
    expect(saved).toMatchObject({
      message: '读 ~/a 失败',
      argv: ['ai', 'init', 'https://git.example.com/t.git'],
      stack: 'Error\n    at ~/a.ts:1:1',
    })
  })
})

function bug(message: string): NewBug {
  return {
    version: '1.0.0',
    node: 'v24.0.0',
    os: 'darwin 24.0.0 arm64',
    argv: ['check'],
    code: 'INTERNAL',
    kind: 'internal',
    message,
    stack: `Error: ${message}`,
  }
}
