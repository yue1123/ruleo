/**
 * 报错带文档链接：链接在报错的最后一行，`--json` 的 `error.docs` 是完整地址。
 * ruleo 的文档站来自包自己 package.json 的 homepage，用例里用 runCli 的 `links` 给假的
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { runCli } from '../src/testing.ts'
import { readOwnPackage } from '../src/core/updates/package.ts'
import { API, project, PACKAGE_ROOT, HELLO_PROJECT } from './helpers.ts'

const HOMEPAGE = 'https://docs.example.com/ruleo'
const links = { homepage: HOMEPAGE }

interface JsonError {
  ok: false
  error?: { code: string; message: string; docs?: string }
  items?: { error?: { code: string; docs?: string } }[]
}

async function runJson(cwd: string, argv: string[], homepage = links): Promise<JsonError> {
  const { stdout } = await runCli(['--json', ...argv], { cwd, links: homepage })
  return JSON.parse(stdout) as JsonError
}

function PLUGIN(body: string): Record<string, string> {
  return {
    'ruleo.config.ts': `
import { UsageError } from '${API}'
const run = (handler) => async () => ({ run: handler })
export default { plugins: [{ name: 'p', apiVersion: 1, ${body} }] }
`,
  }
}

describe('报错带文档链接', () => {
  it('内置命令的报错链到命令参考里这个命令的那一节，在最后一行', async () => {
    const cwd = project({})
    const { exitCode, stderr } = await runCli(['changelog', '--since', 'abc'], { cwd, links })
    expect(exitCode).toBe(2)
    const lines = stderr.trimEnd().split('\n')
    expect(lines[0]).toMatch(/^--since 写一个完整的版本号/u)
    expect(lines.at(-1)).toBe(`文档：${HOMEPAGE}/cli/reference#changelog`)

    expect(await runJson(cwd, ['changelog', '--since', 'abc'])).toMatchObject({
      error: { code: 'CHANGELOG_INVALID_VERSION', docs: `${HOMEPAGE}/cli/reference#changelog` },
    })
  })

  it('没配文档站时不输出链接，JSON 里也没有 docs', async () => {
    const cwd = project({})
    const { stderr } = await runCli(['changelog', '--since', 'abc'], { cwd })
    expect(stderr).not.toContain('文档：')
    expect(stderr.trimEnd().split('\n')).toHaveLength(1)
    const json = await runJson(cwd, ['changelog', '--since', 'abc'], {} as typeof links)
    expect(json.error).not.toHaveProperty('docs')
  })

  it('内核自己的用法错误链到命令参考', async () => {
    const cwd = project(HELLO_PROJECT)
    const { stderr } = await runCli(['nope'], { cwd, links })
    expect(stderr.trimEnd().split('\n').at(-1)).toBe(`文档：${HOMEPAGE}/cli/reference`)
    const option = await runJson(cwd, ['hello:greet', 'a', '--nope'])
    expect(option.error?.docs).toBe(`${HOMEPAGE}/cli/reference#conventions`)
  })

  it('外部插件的 UsageError 写完整地址时原样输出，写站内路径时不输出', async () => {
    const cwd = project(
      PLUGIN(`commands: {
        full: { description: 'x', run: run(() => { throw new UsageError('先部署。', { docs: 'https://wiki.example.com/deploy' }) }) },
        site: { description: 'x', run: run(() => { throw new UsageError('先部署。', { docs: '/cli/reference#run' }) }) },
        none: { description: 'x', run: run(() => { throw new UsageError('先部署。') }) },
      }`),
    )
    const full = await runCli(['full'], { cwd, links })
    expect(full.stderr).toBe('先部署。\n文档：https://wiki.example.com/deploy\n')
    // 没配 ruleo 的文档站也输出：地址是插件自己的
    const withoutHomepage = await runCli(['full'], { cwd })
    expect(withoutHomepage.stderr).toContain('https://wiki.example.com/deploy')
    const site = await runCli(['site'], { cwd, links })
    expect(site.stderr).toBe('先部署。\n')
    const none = await runCli(['none'], { cwd, links })
    expect(none.stderr).toBe('先部署。\n')
  })

  it('一次执行几条时，出错的那一条带上链接', async () => {
    const cwd = project(
      PLUGIN(`subcommands: { check: { boom: { description: 'x', run: run(() => {
        throw new UsageError('先部署。', { docs: 'https://wiki.example.com/deploy' })
      }) } } }`),
    )
    const { stdout } = await runCli(['check', 'boom'], { cwd, links })
    expect(stdout).toContain('  先部署。\n  文档：https://wiki.example.com/deploy\n')
    const json = await runJson(cwd, ['check', 'boom'])
    expect(json.items?.[0]?.error?.docs).toBe('https://wiki.example.com/deploy')
    const patch = await runCli(['check', 'boom', '--patch'], { cwd, links })
    expect(patch.stderr).toBe('先部署。\n文档：https://wiki.example.com/deploy\n')
  })
})

describe('从包自己的 package.json 读地址', () => {
  it('末尾的 / 和 bugs.url 的 /issues 去掉', () => {
    const root = project({
      'package.json': {
        name: '@ruleo/cli',
        version: '1.2.3',
        homepage: 'https://docs.example.com/ruleo/',
        bugs: { url: 'https://gitlab.example.com/fe/cli/-/issues' },
      },
    })
    expect(readOwnPackage(path.join(root, 'src/core'))).toEqual({
      name: '@ruleo/cli',
      version: '1.2.3',
      links: {
        homepage: 'https://docs.example.com/ruleo',
        issues: 'https://gitlab.example.com/fe/cli',
      },
    })
  })

  it('没写、空的、不是网址都算没配；bugs 写成字符串也认', () => {
    for (const homepage of [undefined, '', 'docs/', 'http://']) {
      const root = project({ 'package.json': { name: 'x', version: '1.0.0', homepage } })
      expect(readOwnPackage(root).links.homepage).toBeUndefined()
    }
    const root = project({
      'package.json': { name: 'x', version: '1.0.0', bugs: 'https://github.com/o/r/issues' },
    })
    expect(readOwnPackage(root).links.issues).toBe('https://github.com/o/r')
  })

  it('源码里往上找到的是 @ruleo/cli 自己的 package.json', () => {
    expect(readOwnPackage(path.join(PACKAGE_ROOT, 'src/core')).name).toBe('@ruleo/cli')
  })
})
