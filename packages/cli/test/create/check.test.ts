/** `ruleo upgrade-template --check`：真实地问一个本地的模板仓库 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { runCli } from '../../src/testing.ts'
import { BASIC_REPO, emptyDirectory, templateRepository } from './helpers.ts'
import { git, dataOf, useHome, commitAll, write as writeFile } from '../helpers.ts'

const home = useHome()

async function created() {
  const source = templateRepository(BASIC_REPO, true)
  const cwd = emptyDirectory()
  const argv = ['create', 'app', '-t', 'app', '--source', source, '--ref', 'main']
  const { exitCode, stderr } = await runCli(argv, { cwd })
  expect(exitCode, stderr).toBe(0)
  const directory = path.join(cwd, 'app')
  commitAll(directory)
  return { source, directory, commit: git(source, 'rev-parse', 'HEAD').trim() }
}

function release(source: string): string {
  writeFile(source, 'layers/base/new.txt', 'new\n')
  commitAll(source)
  return git(source, 'rev-parse', 'HEAD').trim()
}

describe('ruleo upgrade-template --check', () => {
  it('没有更新、有更新各说什么；不改文件，工作区有改动也能查', async () => {
    const { source, directory, commit } = await created()
    const latest = await runCli(['upgrade-template', '--check'], { cwd: directory })
    expect(latest).toMatchObject({ exitCode: 0, stderr: '' })
    expect(latest.stdout).toContain(`已经是最新的模板了（${commit.slice(0, 7)}）`)

    const next = release(source)
    writeFile(directory, 'dirty.txt', '')
    const { exitCode, stdout } = await runCli(['upgrade-template', '--check'], { cwd: directory })
    expect(exitCode).toBe(0)
    expect(stdout).toContain(`模板有更新：${commit.slice(0, 7)} → ${next.slice(0, 7)}`)
    expect(stdout).toContain('升级请运行：pnpm ruleo upgrade-template')
    expect(git(directory, 'status', '--porcelain')).toBe('?? dirty.txt\n')
  })

  it('后台那样运行：不在项目里，参数写全就行；结果记进 ~/.ruleo/update/', async () => {
    const { source, commit } = await created()
    const next = release(source)
    const { exitCode, stdout } = await runCli(
      [
        'upgrade-template',
        '--check',
        '--source',
        source,
        '--from',
        commit,
        '--ref',
        'main',
        '--json',
      ],
      { cwd: emptyDirectory() },
    )
    expect(exitCode).toBe(0)
    const status = {
      from: { commit, name: commit.slice(0, 7) },
      to: { commit: next, name: next.slice(0, 7) },
    }
    expect(dataOf(stdout)).toEqual(status)
    const file = path.join(home.current, '.ruleo/update/template-latest.json')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      [`${source}#main@${commit}`]: { at: expect.any(String) as string, ...status },
    })
  })

  it('不在项目里又没写 --from：说清楚缺什么；仓库连不上：报拉取失败', async () => {
    const cwd = emptyDirectory()
    const bare = await runCli(['upgrade-template', '--check', '--json'], { cwd })
    expect(bare.exitCode).toBe(2)
    expect(bare.stdout).toContain('CREATE_NO_PROVENANCE')
    const argv = ['--source', path.join(cwd, 'missing'), '--from', 'a'.repeat(40), '--json']
    const missing = await runCli(['upgrade-template', '--check', ...argv], { cwd })
    expect(missing.exitCode).toBe(2)
    expect(missing.stdout).toContain('CREATE_FETCH_FAILED')
  })
})
