/** 固定团队仓库的版本：分支跟着走，tag 和提交不动；找不到时报错、原来的内容不变 */

import path from 'node:path'
import { renameSync } from 'node:fs'
import { it, expect, describe, beforeEach } from 'vitest'

import { git } from '../helpers.ts'
import {
  ai,
  read,
  aiJson,
  connect,
  hasFile,
  install,
  useHome,
  snapshot,
  changeTeam,
  exitCodeOf,
  errorCodeOf,
} from './helpers.ts'

const home = useHome()

const RULE = '.claude/rules/commit.md'

beforeEach(() => {
  install(home.current, ['claude'])
})

/** main 上 v1 → v2；tag v1.0.0 在第一个提交上；beta 分支从 v1 分出来 */
async function versions(scope: 'user' | 'workspace' = 'workspace') {
  const { cwd, team } = await connect({ scope })
  changeTeam(team, { 'rules/commit.md': 'v1\n', 'rules/old.md': '旧\n' })
  git(team, 'tag', 'v1.0.0')
  const first = git(team, 'rev-parse', 'HEAD').trim()
  git(team, 'switch', '--quiet', '--create', 'beta')
  changeTeam(team, { 'rules/commit.md': 'beta\n' })
  git(team, 'switch', '--quiet', 'main')
  changeTeam(team, { 'rules/commit.md': 'v2\n', 'rules/old.md': undefined })
  await ai(cwd, 'pull')
  const base = scope === 'user' ? home.current : cwd
  expect(read(base, RULE)).toBe('v2\n')
  return { cwd, team, first, base }
}

async function pinOf(cwd: string) {
  const { item } = await aiJson(cwd, 'status')
  return item?.data?.scopes[0]?.pin
}

describe.each(['workspace', 'user'] as const)('pin（%s）', (scope) => {
  it('固定到 tag：内容换过去，团队更新了也不变；unpin 以后回到默认分支', async () => {
    const { cwd, team, first, base } = await versions(scope)
    const pinned = await ai(cwd, 'pin', 'v1.0.0')
    expect(pinned.exitCode).toBe(0)
    expect(pinned.stdout).toContain('固定在 tag v1.0.0')
    // 只记下来，pull 才写
    expect(read(base, RULE)).toBe('v2\n')
    expect(await exitCodeOf(cwd, 'status')).toBe(1)

    changeTeam(team, { 'rules/commit.md': 'v3\n' })
    await ai(cwd, 'pull')
    expect(read(base, RULE)).toBe('v1\n')
    expect(hasFile(base, '.claude/rules/old.md')).toBe(true)
    expect(await pinOf(cwd)).toEqual({ ref: 'v1.0.0', kind: 'tag', commit: first })
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    const again = await ai(cwd, 'pull')
    expect(again.stdout).toContain('已经是最新的')

    expect(await exitCodeOf(cwd, 'unpin')).toBe(0)
    await ai(cwd, 'pull')
    expect(read(base, RULE)).toBe('v3\n')
    expect(hasFile(base, '.claude/rules/old.md')).toBe(false)
    expect(await pinOf(cwd)).toBeUndefined()
  })

  it('固定着也能全部卸载干净', async () => {
    const { cwd, base } = await versions(scope)
    await ai(cwd, 'pin', 'v1.0.0')
    await ai(cwd, 'pull')
    await ai(cwd, 'uninstall')
    expect(hasFile(base, RULE)).toBe(false)
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })
})

describe('pin', () => {
  it('固定到分支：跟着分支的新提交走', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'pin', 'beta')
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('beta\n')
    git(team, 'switch', '--quiet', 'beta')
    changeTeam(team, { 'rules/commit.md': 'beta 2\n' })
    git(team, 'switch', '--quiet', 'main')
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('beta 2\n')
    expect(await pinOf(cwd)).toEqual({ ref: 'beta', kind: 'branch' })
  })

  it('固定到提交：短的提交号也行', async () => {
    const { cwd, first } = await versions()
    await ai(cwd, 'pin', first.slice(0, 8))
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('v1\n')
    expect(await pinOf(cwd)).toEqual({ ref: first.slice(0, 8), kind: 'commit', commit: first })
  })

  it.each(['nope', 'main~1', 'HEAD', 'deadbeef1', '--all'])(
    '没有 %s 这个版本：报错，原来的内容和记录都不变',
    async (reference) => {
      const { cwd } = await versions()
      const before = snapshot(cwd)
      const { error } = await aiJson(cwd, 'pin', '--', reference)
      expect(error?.code).toBe('AI_REF_NOT_FOUND')
      expect(await exitCodeOf(cwd, 'status')).toBe(0)
      expect(await pinOf(cwd)).toBeUndefined()
      expect(snapshot(cwd)).toEqual(before)
    },
  )

  it('分支和 tag 同名：让人写清楚是哪个', async () => {
    const { cwd, team } = await versions()
    git(team, 'tag', 'beta')
    expect(await errorCodeOf(cwd, 'pin', 'beta')).toBe('AI_REF_AMBIGUOUS')
    await ai(cwd, 'pin', 'refs/heads/beta')
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('beta\n')
    expect(await pinOf(cwd)).toEqual({ ref: 'refs/heads/beta', kind: 'branch' })
  })

  it('固定的分支后来删了：pull 报错，不退回默认分支', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'pin', 'beta')
    await ai(cwd, 'pull')
    git(team, 'branch', '--quiet', '--delete', '--force', 'beta')
    expect(await errorCodeOf(cwd, 'pull')).toBe('AI_REF_NOT_FOUND')
    expect(read(cwd, RULE)).toBe('beta\n')
  })

  it('固定的 tag 后来删了：pull 报错，内容不变；别人也固定不到它', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'pin', 'v1.0.0')
    await ai(cwd, 'pull')
    git(team, 'tag', '--delete', 'v1.0.0')
    expect(await errorCodeOf(cwd, 'pull')).toBe('AI_REF_NOT_FOUND')
    expect(read(cwd, RULE)).toBe('v1\n')
    expect(await errorCodeOf(cwd, 'pin', 'v1.0.0')).toBe('AI_REF_NOT_FOUND')
    expect(await errorCodeOf(cwd, 'pin', '')).toBe('AI_EMPTY_OPTION')
    expect(await exitCodeOf(cwd, 'unpin')).toBe(0)
  })

  it('tag 被移动了：警告，还用原来的提交', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'pin', 'v1.0.0')
    git(team, 'tag', '--force', 'v1.0.0', 'main')
    const { stderr } = await ai(cwd, 'pull')
    expect(stderr).toContain('v1.0.0 指向了别的提交')
    expect(read(cwd, RULE)).toBe('v1\n')
  })

  it('那个版本的内容写错了：报错，不固定', async () => {
    const { cwd, team } = await versions()
    git(team, 'switch', '--quiet', 'beta')
    changeTeam(team, { 'mcp/mcp.json': '{' })
    git(team, 'switch', '--quiet', 'main')
    expect(await errorCodeOf(cwd, 'pin', 'beta')).toBe('AI_TEAM_INVALID')
    expect(await pinOf(cwd)).toBeUndefined()
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('断网：pin 报错；已经固定的 pull 用本地的那个版本，unpin 用上次拉到的默认分支', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'pin', 'v1.0.0')
    renameSync(team, path.join(path.dirname(team), `${path.basename(team)}-moved`))
    expect(await errorCodeOf(cwd, 'pin', 'beta')).toBe('AI_FETCH_FAILED')
    const pull = await ai(cwd, 'pull')
    expect(pull.exitCode).toBe(0)
    expect(pull.stderr).toContain('拉取团队仓库失败')
    expect(read(cwd, RULE)).toBe('v1\n')
    expect(await exitCodeOf(cwd, 'unpin')).toBe(0)
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('v2\n')
  })

  it('你改过的文件：换版本时照样保留', async () => {
    const { cwd } = await versions()
    const { writeFileSync } = await import('node:fs')
    writeFileSync(path.join(cwd, RULE), '我的\n')
    await ai(cwd, 'pin', 'v1.0.0')
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('我的\n')
  })

  it('两个范围都接入了：要写 --scope', async () => {
    const { cwd, team } = await versions()
    await ai(cwd, 'init', team, '--scope', 'user')
    expect(await errorCodeOf(cwd, 'pin', 'beta')).toBe('AI_SCOPE_REQUIRED')
    expect(await exitCodeOf(cwd, 'pin', 'beta', '--scope', 'user')).toBe(0)
    await ai(cwd, 'pull')
    expect(read(cwd, RULE)).toBe('v2\n')
    expect(read(home.current, RULE)).toBe('beta\n')
  })
})
