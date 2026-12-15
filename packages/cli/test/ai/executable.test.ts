/** skill 里的脚本：团队仓库里能直接执行的，同步过去以后也要能直接执行 */

import path from 'node:path'
import { statSync, chmodSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { it, expect, describe, beforeEach } from 'vitest'

import { git } from '../helpers.ts'
import {
  ai,
  read,
  write,
  aiJson,
  connect,
  install,
  useHome,
  changeTeam,
  exitCodeOf,
  DEPLOY_SKILL,
  teamRepository,
} from './helpers.ts'

const home = useHome()

beforeEach(() => {
  install(home.current)
})

const SCRIPT = 'skills/deploy/run.sh'
const COPY = '.claude/skills/deploy/run.sh'
const CONTENT = '#!/bin/sh\necho deployed\n'

function isExecutable(directory: string, file: string) {
  return (statSync(path.join(directory, file)).mode & 0o111) !== 0
}

/** 给团队仓库里的脚本加上可执行权限，提交 */
function addMode(team: string) {
  chmodSync(path.join(team, SCRIPT), 0o755)
  changeTeam(team, {})
}

function executableTeam() {
  const team = teamRepository({
    'skills/deploy/SKILL.md': DEPLOY_SKILL,
    'skills/deploy/notes.md': 'x\n',
    [SCRIPT]: CONTENT,
  })
  addMode(team)
  return team
}

describe.each(['workspace', 'user'] as const)('可执行权限（%s）', (scope) => {
  const baseOf = (cwd: string) => (scope === 'user' ? home.current : cwd)

  it('跟着脚本一起同步，直接能运行；别的文件不加', async () => {
    const { cwd } = await connect({ team: executableTeam(), scope })
    const base = baseOf(cwd)
    expect(execFileSync(path.join(base, COPY), { encoding: 'utf8' })).toBe('deployed\n')
    expect(isExecutable(base, '.agents/skills/deploy/run.sh')).toBe(true)
    expect(isExecutable(base, '.claude/skills/deploy/notes.md')).toBe(false)
    expect(isExecutable(base, '.claude/skills/deploy/SKILL.md')).toBe(false)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('以前同步的副本没有权限、内容一样：status 看得出来，pull 补上，再 pull 不变', async () => {
    const { cwd } = await connect({ team: executableTeam(), scope })
    const base = baseOf(cwd)
    chmodSync(path.join(base, COPY), 0o644)
    expect(await exitCodeOf(cwd, 'status')).toBe(1)
    expect(isExecutable(base, COPY)).toBe(false)
    await ai(cwd, 'pull')
    expect(isExecutable(base, COPY)).toBe(true)
    const again = await ai(cwd, 'pull')
    expect(again.stdout).toContain('已经是最新的')
    await ai(cwd, 'uninstall')
    expect(await exitCodeOf(cwd, 'status')).toBe(2)
  })
})

describe('权限和归属', () => {
  it('团队后来才加上权限：只有权限变了也同步', async () => {
    const team = teamRepository({ 'skills/deploy/SKILL.md': DEPLOY_SKILL, [SCRIPT]: CONTENT })
    const { cwd } = await connect({ team })
    expect(isExecutable(cwd, COPY)).toBe(false)
    addMode(team)
    await ai(cwd, 'pull')
    expect(isExecutable(cwd, COPY)).toBe(true)
  })

  it('你自己加的权限留着，内容更新以后也在', async () => {
    const team = teamRepository({ 'skills/deploy/SKILL.md': DEPLOY_SKILL, [SCRIPT]: CONTENT })
    const { cwd } = await connect({ team })
    chmodSync(path.join(cwd, COPY), 0o755)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    changeTeam(team, { [SCRIPT]: `${CONTENT}echo again\n` })
    await ai(cwd, 'pull')
    expect(read(cwd, COPY)).toContain('again')
    expect(isExecutable(cwd, COPY)).toBe(true)
  })

  it('你改过内容的、不是 ruleo 写的：权限也不动', async () => {
    const team = executableTeam()
    const { cwd } = await connect({ team })
    write(cwd, COPY, '我改的\n')
    chmodSync(path.join(cwd, COPY), 0o644)
    await ai(cwd, 'pull')
    expect(isExecutable(cwd, COPY)).toBe(false)

    const other = await connect({ team: executableTeam(), files: { [COPY]: CONTENT } })
    expect(isExecutable(other.cwd, COPY)).toBe(false)
    const { item } = await aiJson(other.cwd, 'status')
    expect(item?.ok).toBe(true)
    expect(git(other.cwd, 'status', '--porcelain')).toBe('')
  })
})
