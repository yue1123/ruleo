/**
 * ruleo bug：把记下的报错整理成 issue。剪贴板和浏览器用插件选项换成假的，不会真的打开。
 * 记录怎么写、怎么脱敏在 test/bugs.test.ts
 */

import { it, expect, describe } from 'vitest'

import type { Open } from '../../src/plugins/bug/system.ts'
import type { RunCommandOptions } from '../../src/testing.ts'
import type { Bugs, Copy, BugRecord, RuleoLinks } from '../../src/index.ts'

import { project, useHome } from '../helpers.ts'
import { bug } from '../../src/plugins/bug/index.ts'
import { KEYS, inFakeTerminal } from '../terminal.ts'
import { runCli, runCommand } from '../../src/testing.ts'
import { hostOf, newIssuePage, composeIssue, MAX_URL_LENGTH } from '../../src/plugins/bug/issue.ts'

useHome()

const RECORD: BugRecord = {
  id: '2026-12-22T01-02-03.000Z-aaaa',
  time: '2026-12-22T01:02:03.000Z',
  version: '1.2.3',
  node: 'v24.15.0',
  os: 'darwin 24.6.0 arm64',
  install: { install: 'global', manager: 'pnpm' },
  argv: ['check', '--changed'],
  code: 'UNCAUGHT',
  kind: 'internal',
  message: '有一个没被接住的异常：boom',
  stack: 'Error: boom\n    at ~/x.ts:1:1',
  plugin: 'check',
}
const OLDER: BugRecord = { ...RECORD, id: '2026-12-21-bbbb', code: 'INTERNAL', message: '更早的' }
const ENVIRONMENT = { version: '1.2.3', node: 'v24.15.0', os: 'linux 6.1 x64' }
const GITHUB: RuleoLinks = { homepage: undefined, issues: 'https://github.com/fe/cli' }

/** 假的剪贴板和浏览器：记下被调用了什么 */
function system(opened: 'opened' | 'unavailable' = 'opened') {
  const calls = { copied: [] as string[], opened: [] as string[] }
  const copy: Copy = (text) => {
    calls.copied.push(text)
    return Promise.resolve('command')
  }
  const open: Open = (url) => {
    calls.opened.push(url)
    return Promise.resolve(opened)
  }
  return { calls, plugin: bug({ copy, open }) }
}

function fakeBugs(records: BugRecord[], links: RuleoLinks = GITHUB): Partial<Bugs> {
  return {
    records: () => Promise.resolve(records),
    environment: () => Promise.resolve(ENVIRONMENT),
    links: () => Promise.resolve(links),
  }
}

function runBug(
  plugin: ReturnType<typeof system>['plugin'],
  options: RunCommandOptions,
): ReturnType<typeof runCommand> {
  return runCommand(plugin, 'bug', options)
}

describe('整理成 issue', () => {
  it('标题带 code、命令和报错的第一行；正文有环境、命令、报错和折叠的堆栈', () => {
    const { title, body } = composeIssue(RECORD, RECORD)
    expect(title).toBe('[UNCAUGHT] ruleo check：有一个没被接住的异常：boom')
    expect(body).toContain('| ruleo | 1.2.3 |')
    expect(body).toContain('| 怎么装的 | 全局（pnpm） |')
    expect(body).toContain('| 出错的命令来自 | check |')
    expect(body).toContain('```sh\nruleo check --changed\n```')
    expect(body).toContain('<details>\n<summary>堆栈</summary>\n\n```\nError: boom\n')
    expect(body).toContain('## 复现步骤')
  })

  it('标题写出错的子命令的全名，旧的记录没有时取第一个词', () => {
    const record: BugRecord = {
      ...RECORD,
      argv: ['info', 'project', '--json'],
      command: 'info project',
    }
    expect(composeIssue(record, record).title).toBe(
      '[UNCAUGHT] ruleo info project：有一个没被接住的异常：boom',
    )
    const old: BugRecord = { ...RECORD, argv: ['info', 'project'] }
    expect(composeIssue(old, old).title).toBe('[UNCAUGHT] ruleo info：有一个没被接住的异常：boom')
  })

  it('没有报错时只有环境信息，标题留给人改', () => {
    const { title, body } = composeIssue(ENVIRONMENT, undefined)
    expect(title).toBe('ruleo：（一句话说明遇到的问题）')
    expect(body).toContain('| 怎么装的 | 认不出来 |')
    expect(body).not.toContain('## 报错')
  })

  it('标题太长时截断；报错里有 ``` 时围栏更长', () => {
    const long = { ...RECORD, message: `${'很'.repeat(100)}\n第二行`, stack: 'a ``` b' }
    const { title, body } = composeIssue(ENVIRONMENT, long)
    expect(title).toBe(`[UNCAUGHT] ruleo check：${'很'.repeat(79)}…`)
    expect(body).toContain('````\na ``` b\n````')
  })
})

describe('新建 issue 的页面', () => {
  const issue = { title: '标题 & 问题', body: '正文 #1' }

  it('GitHub：/issues/new?title=&body=', () => {
    expect(newIssuePage('https://github.com/fe/cli', issue)).toEqual({
      url: 'https://github.com/fe/cli/issues/new?title=%E6%A0%87%E9%A2%98%20%26%20%E9%97%AE%E9%A2%98&body=%E6%AD%A3%E6%96%87%20%231',
      prefilled: 'all',
    })
  })

  it('GitLab（自建的也认）：/-/issues/new?issue[title]=&issue[description]=', () => {
    const { url } = newIssuePage('https://gitlab.example.com/fe/cli', issue)
    const parsed = new URL(url)
    expect(parsed.pathname).toBe('/fe/cli/-/issues/new')
    expect(parsed.searchParams.get('issue[title]')).toBe(issue.title)
    expect(parsed.searchParams.get('issue[description]')).toBe(issue.body)
  })

  it('正文太长时只预填标题', () => {
    const page = newIssuePage('https://github.com/fe/cli', { title: 't', body: 'x'.repeat(9000) })
    expect(page).toEqual({
      url: 'https://github.com/fe/cli/issues/new?title=t',
      prefilled: 'title',
    })
    const fits = newIssuePage('https://github.com/fe/cli', { title: 't', body: 'x'.repeat(7900) })
    expect(fits.prefilled).toBe('all')
    expect(fits.url.length).toBeLessThanOrEqual(MAX_URL_LENGTH)
  })

  it('认不出的托管：只打开 issues 页面，不预填', () => {
    expect(hostOf('https://code.example.com/fe/cli')).toBeUndefined()
    expect(newIssuePage('https://code.example.com/fe/cli', issue)).toEqual({
      url: 'https://code.example.com/fe/cli/issues',
      prefilled: 'none',
    })
  })
})

describe('ruleo bug', () => {
  it('--json：给出标题、正文和地址，不动剪贴板、不开浏览器', async () => {
    const { calls, plugin } = system()
    const { result } = await runBug(plugin, {
      mode: { json: true, interactive: true },
      bugs: fakeBugs([RECORD, OLDER]),
    })
    expect(result.data).toMatchObject({
      title: '[UNCAUGHT] ruleo check：有一个没被接住的异常：boom',
      url: expect.stringMatching(/^https:\/\/github\.com\/fe\/cli\/issues\/new\?title=/u),
      prefilled: 'all',
      record: RECORD.id,
    })
    expect(calls).toEqual({ copied: [], opened: [] })
  })

  it('agent 里：输出正文和地址，不动剪贴板、不开浏览器', async () => {
    const { calls, plugin } = system()
    const { result } = await runBug(plugin, {
      mode: { agent: true },
      bugs: fakeBugs([RECORD]),
    })
    expect(result.text).toMatch(/^\[UNCAUGHT\] ruleo check：/u)
    expect(result.text).toContain('## 环境')
    expect(result.text).toMatch(
      /新建 issue（已预填）：https:\/\/github\.com\/fe\/cli\/issues\/new\?/u,
    )
    expect(calls).toEqual({ copied: [], opened: [] })
  })

  it('没有记录：只整理环境信息', async () => {
    const { plugin } = system()
    const { result } = await runBug(plugin, { mode: { json: true }, bugs: fakeBugs([]) })
    expect(result.data).not.toHaveProperty('record')
    expect(result.data).toMatchObject({ title: 'ruleo：（一句话说明遇到的问题）' })
  })

  it('没配仓库：只输出内容，说明在哪里配', async () => {
    const { calls, plugin } = system()
    const links = { homepage: undefined, issues: undefined }
    const { result } = await runBug(plugin, { bugs: fakeBugs([RECORD], links) })
    expect(result.text).toContain('package.json 里的 bugs.url')
    expect(result.data).not.toHaveProperty('url')
    expect(calls.opened).toEqual([])
  })

  it('终端前的人：先显示内容，再复制、打开预填好的页面', async () => {
    const { calls, plugin } = system()
    const { result, logs } = await inFakeTerminal(
      (terminal) =>
        runBug(plugin, {
          mode: { interactive: true },
          terminal,
          args: { last: true },
          bugs: fakeBugs([RECORD, OLDER]),
        }),
      [],
    )
    expect(logs.join('\n')).toContain('[UNCAUGHT] ruleo check')
    expect(calls.copied).toEqual([expect.stringMatching(/^\[UNCAUGHT\] ruleo check：.*\n\n## /u)])
    expect(calls.opened).toEqual([expect.stringContaining('github.com/fe/cli/issues/new?')])
    expect(result.text).toBe(
      '上面的内容已经复制到剪贴板。\n在浏览器里打开了预填好的新建 issue 页面：补上「发生了什么」和复现步骤，看过再提交。',
    )
  })

  it('正文太长：页面只预填标题，剪贴板里只有正文', async () => {
    const { calls, plugin } = system()
    const long = { ...RECORD, stack: 'x'.repeat(9000) }
    const { result } = await inFakeTerminal(
      (terminal) =>
        runBug(plugin, {
          mode: { interactive: true },
          terminal,
          args: { last: true },
          bugs: fakeBugs([long]),
        }),
      [],
    )
    expect(calls.copied).toEqual([expect.stringMatching(/^## 发生了什么/u)])
    expect(result.text).toContain('从剪贴板粘贴正文')
  })

  it('认不出的托管：剪贴板里有标题和正文，不说预填了标题', async () => {
    const { calls, plugin } = system()
    const { result } = await inFakeTerminal(
      (terminal) =>
        runBug(plugin, {
          mode: { interactive: true },
          terminal,
          args: { last: true },
          bugs: fakeBugs([RECORD], {
            homepage: undefined,
            issues: 'https://code.example.com/fe/cli',
          }),
        }),
      [],
    )
    expect(calls.opened).toEqual(['https://code.example.com/fe/cli/issues'])
    expect(calls.copied).toEqual([expect.stringMatching(/^\[UNCAUGHT\] ruleo check：/u)])
    expect(result.text).toContain('上面的内容已经复制到剪贴板')
    expect(result.text).toContain('没有预填')
    expect(result.text).not.toContain('只填了标题')
  })

  it('打不开浏览器时给出地址', async () => {
    const { plugin } = system('unavailable')
    const { result } = await inFakeTerminal(
      (terminal) =>
        runBug(plugin, {
          mode: { interactive: true },
          terminal,
          args: { last: true },
          bugs: fakeBugs([RECORD]),
        }),
      [],
    )
    expect(result.text).toMatch(/打不开浏览器，自己打开这个地址：https:\/\/github\.com\//u)
  })

  it('有几条记录时让人选，默认最近的；也可以只整理环境信息', async () => {
    const { calls, plugin } = system()
    const bugs = fakeBugs([RECORD, OLDER])
    const start = (terminal: Parameters<Parameters<typeof inFakeTerminal>[0]>[0]) =>
      runBug(plugin, { mode: { interactive: true, json: true }, terminal, bugs })

    const second = await inFakeTerminal(start, [
      { until: '整理哪一次报错', keys: [KEYS.down, KEYS.enter] },
    ])
    expect(second.result.data).toMatchObject({ record: OLDER.id })

    const none = await inFakeTerminal(start, [
      { until: '整理哪一次报错', keys: [KEYS.down, KEYS.down, KEYS.enter] },
    ])
    expect(none.result.data).not.toHaveProperty('record')

    const cancelled = await inFakeTerminal(start, [
      { until: '整理哪一次报错', keys: [KEYS.escape] },
    ])
    expect(cancelled.result.exitCode).toBe(130)
    expect(calls.opened).toEqual([])
  })

  it('内置命令 bug 和别名 issue；没有记录时照样能用', async () => {
    const cwd = project({})
    for (const name of ['bug', 'issue']) {
      const { exitCode, stdout } = await runCli(['--json', name], { cwd })
      expect(exitCode).toBe(0)
      const json = JSON.parse(stdout) as { items: { name: string; data: { title: string } }[] }
      expect(json.items[0]).toMatchObject({
        name: 'bug',
        data: { title: 'ruleo：（一句话说明遇到的问题）' },
      })
    }
  })
})
