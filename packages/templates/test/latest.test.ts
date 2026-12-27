/** 查模板仓库最新的提交：真实的 git 仓库，用 git ls-remote 问 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { it, expect, describe, onTestFinished } from 'vitest'

import { checkSource } from '../src/index.ts'
import { compareUrlOf } from '../src/latest.ts'

function repository() {
  const created = mkdtempSync(path.join(tmpdir(), 'ruleo-latest-'))
  const directory = realpathSync(created)
  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true })
  })
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com']
  const git = (...parameters: string[]): string =>
    execFileSync('git', [...identity, ...parameters], { cwd: directory, encoding: 'utf8' }).trim()
  git('init', '--quiet', '--initial-branch=main')
  const commit = (message: string): string => {
    git('-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '--allow-empty', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  return { directory, git, commit }
}

describe('checkSource', () => {
  it('没有 tag：版本是提交号的前 7 位；没有变时两边一样', async () => {
    const { directory, commit } = repository()
    const from = commit('一')
    const short = { commit: from, name: from.slice(0, 7) }
    expect(await checkSource(directory, { from, cwd: directory })).toEqual({
      from: short,
      to: short,
    })
    const next = commit('二')
    expect(await checkSource(directory, { from, cwd: directory })).toEqual({
      from: short,
      to: { commit: next, name: next.slice(0, 7) },
    })
  })

  it('提交上有 tag：版本是 tag，带注释的 tag 认它指向的提交，几个时用更具体的', async () => {
    const { directory, git, commit } = repository()
    const from = commit('一')
    git('tag', 'v1.0.0')
    commit('二')
    git('tag', 'v1')
    git('tag', '-a', 'v1.1.0', '-m', '发布')
    const { from: old, to } = await checkSource(directory, { from, cwd: directory })
    expect([old.name, to.name]).toEqual(['v1.0.0', 'v1.1.0'])
  })

  it('只认写的那个分支：名字结尾一样的 feature/main 不算', async () => {
    const { directory, git, commit } = repository()
    const from = commit('一')
    git('checkout', '--quiet', '-b', 'feature/main')
    commit('二')
    const { to } = await checkSource(directory, { from, ref: 'main', cwd: directory })
    expect(to.commit).toBe(from)
  })

  it('固定在 tag 或提交上：主分支往前走了也没有更新', async () => {
    const { directory, git, commit } = repository()
    const from = commit('一')
    git('tag', 'v1.0.0')
    commit('二')
    for (const reference of ['v1.0.0', from]) {
      const { to } = await checkSource(directory, { from, ref: reference, cwd: directory })
      expect(to.commit).toBe(from)
    }
  })

  it('from 是缩短的提交号，就是最新的：没有更新', async () => {
    const { directory, commit } = repository()
    const full = commit('一')
    const { from, to } = await checkSource(directory, { from: full.slice(0, 7), cwd: directory })
    expect(from).toEqual(to)
  })

  it('没有这个 ref、仓库不存在：第一行说怎么改', async () => {
    const { directory, commit } = repository()
    const from = commit('一')
    await expect(checkSource(directory, { from, ref: 'nope', cwd: directory })).rejects.toThrow(
      /^检查 ref 写对了没有：.+ 里没有 nope。$/u,
    )
    const missing = path.join(directory, 'missing')
    await expect(checkSource(missing, { from, cwd: directory })).rejects.toThrow(/^查询模板仓库 /u)
  })
})

describe('compareUrlOf', () => {
  it.each([
    ['https://github.com/a/b.git', 'https://github.com/a/b/compare/v1...v2'],
    ['https://github.com/a/b/', 'https://github.com/a/b/compare/v1...v2'],
    ['git@github.com:a/b.git', 'https://github.com/a/b/compare/v1...v2'],
    [
      'git@gitlab.example.com:web/fe/b.git',
      'https://gitlab.example.com/web/fe/b/-/compare/v1...v2',
    ],
    [
      'ssh://git@gitlab.example.com:2222/a/b.git',
      'https://gitlab.example.com/a/b/-/compare/v1...v2',
    ],
    ['http://gitlab.local:8080/a/b.git', 'http://gitlab.local:8080/a/b/-/compare/v1...v2'],
    ['https://token@github.com/a/b.git', 'https://github.com/a/b/compare/v1...v2'],
    ['https://gitee.com/a/b.git', 'https://gitee.com/a/b/compare/v1...v2'],
    ['认不出的平台', undefined],
    ['git@git.example.com:a/b.git', undefined],
    ['/Users/me/github/templates', undefined],
  ])('%s', (source, expected) => {
    expect(compareUrlOf(source, 'v1', 'v2')).toBe(expected)
  })
})
