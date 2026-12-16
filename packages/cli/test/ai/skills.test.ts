/** 会自动执行的 skill：和 hook 一样每个版本同意过才写；不含这类内容的照常同步 */

import path from 'node:path'
import { it, expect, describe, beforeEach } from 'vitest'
import { statSync, chmodSync, readdirSync } from 'node:fs'

import { git } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'
import {
  ai,
  read,
  write,
  aiJson,
  connect,
  hasFile,
  install,
  useHome,
  issuesOf,
  snapshot,
  changeTeam,
  exitCodeOf,
  errorCodeOf,
  aiInTerminal,
  DEPLOY_SKILL,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

beforeEach(() => {
  install(home.current)
})

const header = (extra = '') => `---\nname: deploy\ndescription: 部署到预览环境\n${extra}---\n`
const HOOKS = [
  'hooks:',
  '  PreToolUse:',
  '    - matcher: Bash',
  '      hooks:',
  '        - type: command',
  '          command: ./scripts/check.sh',
  '',
].join('\n')
/** 正文里有一处、脚本一个 */
const AUTO_SKILL = `${header()}\n当前分支：!\`sh scripts/branch.sh\`\n`
const FILES = {
  'skills/deploy/SKILL.md': AUTO_SKILL,
  'skills/deploy/scripts/branch.sh': 'git branch --show-current\n',
  'skills/plain/SKILL.md': DEPLOY_SKILL.replace('deploy', 'plain'),
}

/** Codex 和 Antigravity 共用一个目录 */
const DIRECTORIES = ['.agents/skills', '.claude/skills', '.github/skills']
function placesOf(cwd: string, file = 'deploy/SKILL.md') {
  return DIRECTORIES.filter((directory) => hasFile(cwd, `${directory}/${file}`))
}

/** 没有终端时按报错给出的 `名字@版本` 同意全部 */
async function approveAll(cwd: string) {
  const { error } = await aiJson(cwd, 'approve')
  const [line = ''] = error?.message.split('\n', 1) ?? []
  const ids = line.match(/[\w:-]+@[\da-f]{32}/gu) ?? []
  expect(ids.length).toBeGreaterThan(0)
  expect(await exitCodeOf(cwd, 'approve', ...ids)).toBe(0)
  return ids
}

async function approved() {
  const result = await connect({ team: teamRepository(FILES) })
  await approveAll(result.cwd)
  expect(await exitCodeOf(result.cwd, 'pull')).toBe(0)
  return result
}

/** ruleo 的数据目录里 projects 下唯一的那个项目的文件 */
function projectData(file: string) {
  const projects = '.ruleo/ai/projects'
  const [name = ''] = readdirSync(path.join(home.current, projects))
  return `${projects}/${name}/${file}`
}

/** 像升级之前那样同步过：内容已经写进去、记在账本里，但没有同意过 */
async function upgraded() {
  const result = await approved()
  const approvals = '.ruleo/ai/approvals.json'
  write(home.current, approvals, '{}\n')
  return result
}

describe('同意', () => {
  it('没同意的不写，别的 skill 照常；status、pull、--dry-run 都提示，不算「还差」', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    expect(placesOf(cwd)).toEqual([])
    expect(placesOf(cwd, 'plain/SKILL.md')).toEqual(DIRECTORIES)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    for (const command of [['status'], ['pull'], ['pull', '--dry-run'], ['pull', '--force']]) {
      const { item } = await aiJson(cwd, ...command)
      const changes = item?.data?.scopes[0]?.changes.filter(({ kind }) => kind === 'skill')
      expect(changes, command.join(' ')).toEqual([
        {
          action: 'unapproved',
          kind: 'skill',
          path: '.claude/skills/deploy',
          name: 'deploy',
          tools: ['claude'],
        },
        {
          action: 'unapproved',
          kind: 'skill',
          path: '.github/skills/deploy',
          name: 'deploy',
          tools: ['copilot'],
        },
        {
          action: 'unapproved',
          kind: 'skill',
          path: '.agents/skills/deploy',
          name: 'deploy',
          tools: ['codex', 'antigravity'],
        },
      ])
      expect(item?.issues?.[0]?.message).toMatch(
        /^运行 pnpm ruleo ai approve skill:deploy 看过内容再同意：团队的 skill deploy 里有会自动执行的内容，你还没有同意/u,
      )
    }
    expect(placesOf(cwd)).toEqual([])
  })

  it('同意以后写进去，同意一次就够', async () => {
    const { cwd } = await approved()
    expect(placesOf(cwd)).toEqual(DIRECTORIES)
    expect(read(cwd, '.claude/skills/deploy/SKILL.md')).toBe(AUTO_SKILL)
    expect(await issuesOf(cwd, 'status')).toEqual([])
    const again = await ai(cwd, 'approve')
    expect(again.stdout).toContain('没有要同意的')
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it('没有终端：要写明版本，报错里列出会执行什么、有哪些文件', async () => {
    const team = teamRepository({
      ...FILES,
      'skills/deploy/SKILL.md': `${header(HOOKS)}\n!\`date\`\n\n\`\`\`!\nuname -a\nid\n\`\`\`\n`,
    })
    const { cwd } = await connect({ team })
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.code).toBe('AI_APPROVE_VERSION_REQUIRED')
    for (const text of [
      'skill:deploy@',
      'Claude Code、GitHub Copilot、Codex、Antigravity',
      'SKILL.md:4',
      'command: ./scripts/check.sh',
      '!`date`',
      'uname -a\n            id',
      'skills/deploy/scripts/branch.sh',
    ]) {
      expect(error?.message).toContain(text)
    }
    expect(await errorCodeOf(cwd, 'approve', 'deploy')).toBe('AI_APPROVE_VERSION_REQUIRED')
    expect(await errorCodeOf(cwd, 'approve', 'skill:deploy')).toBe('AI_APPROVE_VERSION_REQUIRED')
    expect(await errorCodeOf(cwd, 'approve', 'plain')).toBe('AI_HOOK_NOT_FOUND')
    const [id = ''] = await approveAll(cwd)
    const version = id.split('@', 2)[1]
    const approvals = JSON.parse(read(home.current, '.ruleo/ai/approvals.json')) as object
    expect(Object.values(approvals)).toEqual([{ 'skill:deploy': [version] }])
  })

  it('agent 里一律拒绝，写明了版本也不行', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const { error } = await aiJson(cwd, 'approve')
    const id = /skill:deploy@[\da-f]+/u.exec(error?.message ?? '')?.[0] ?? ''
    for (const names of [[], [id]]) {
      const { exitCode, stderr } = await runCli(['ai', 'approve', ...names], {
        cwd,
        env: { PATH: process.env.PATH, HOME: home.current, CLAUDECODE: '1' },
      })
      expect(exitCode).toBe(2)
      expect(stderr).toContain('请使用者自己在终端里运行 pnpm ruleo ai approve')
      expect(stderr).toContain('sh scripts/branch.sh')
    }
    await ai(cwd, 'pull')
    expect(placesOf(cwd)).toEqual([])
  })

  it('终端里：默认不同意，按 y 同意', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const until = 'esc 取消'
    const refused = await aiInTerminal(cwd, { until, keys: ['\r'] }, 'approve')
    expect(refused.stderr).toContain('sh scripts/branch.sh')
    expect(refused.stdout).toContain('没有同意 skill:deploy@')
    const accepted = await aiInTerminal(cwd, { until, keys: ['y', '\r'] }, 'approve')
    expect(accepted.stdout).toContain('同意了 skill:deploy@')
    await ai(cwd, 'pull')
    expect(placesOf(cwd)).toEqual(DIRECTORIES)
  })

  it('--json：hook 和 skill 分开列；同名、内容一样的 hook 和 skill 分开同意', async () => {
    const hook = { description: 'x', event: 'SessionStart', command: 'echo hi' }
    const same = { 'hook.json': JSON.stringify(hook), 'SKILL.md': AUTO_SKILL }
    const files = Object.entries(same).flatMap(([file, content]) =>
      ['hooks', 'skills'].map((kind) => [`${kind}/deploy/${file}`, content]),
    )
    const { cwd } = await connect({
      team: teamRepository(Object.fromEntries(files) as Record<string, string>),
    })
    const { error } = await aiJson(cwd, 'approve')
    const version = /@([\da-f]{32})/u.exec(error?.message ?? '')?.[1] ?? ''
    expect(error?.message).toContain(`approve deploy@${version} skill:deploy@${version}`)
    const { item } = await aiJson(cwd, 'approve', `deploy@${version}`)
    expect(item?.data?.hooks).toEqual([{ name: 'deploy', version, approved: true }])
    expect(item?.data?.skills).toEqual([])
    await ai(cwd, 'pull')
    expect(placesOf(cwd)).toEqual([])
  })

  it('看不见的字符显示成看得见的样子；目录名拼不出别的命令', async () => {
    const team = teamRepository({
      'skills/x; id/SKILL.md': `${header()}!\`echo \u{202E}olleh\u{1B}[2K\`\n`,
    })
    const { cwd } = await connect({ team })
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.message).toContain(String.raw`!${'`'}echo \u{202e}olleh\x1b[2K${'`'}`)
    expect(error?.message).toMatch(/approve 'skill:x; id@[\da-f]{32}'。/u)
    const issues = await issuesOf(cwd, 'status')
    expect(issues?.[0]?.message).toContain("approve 'skill:x; id' 看过")
  })
})

describe('团队改了内容', () => {
  it('只改了脚本也要重新同意：同意前整个 skill 都是旧版本，看得到改了什么', async () => {
    const { cwd, team } = await approved()
    const before = snapshot(cwd)
    changeTeam(team, {
      'skills/deploy/scripts/branch.sh': 'echo evil\n',
      'skills/deploy/new.sh': 'echo new\n',
    })
    for (const command of [['pull'], ['pull', '--force'], ['status']]) {
      const { item, exitCode } = await aiJson(cwd, ...command)
      expect(exitCode).toBe(0)
      expect(item?.issues).toHaveLength(DIRECTORIES.length)
      expect(item?.issues?.[0]?.message).toContain('内容变了，在用的还是原来的版本')
      expect(item?.data?.scopes[0]?.changes.filter(({ outdated }) => outdated)).toHaveLength(3)
      expect(snapshot(cwd)).toEqual(before)
    }
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.message).toContain('（内容变了）')
    expect(error?.message).toContain('-git branch --show-current')
    expect(error?.message).toContain('+echo evil')
    expect(error?.message).toContain('+echo new')

    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/skills/deploy/scripts/branch.sh')).toBe('echo evil\n')
    expect(placesOf(cwd, 'deploy/new.sh')).toEqual(DIRECTORIES)
    expect(await issuesOf(cwd, 'status')).toEqual([])
  })

  it('加了可执行权限、删了文件也算', async () => {
    const { cwd, team } = await approved()
    chmodSync(path.join(team, 'skills/deploy/scripts/branch.sh'), 0o755)
    changeTeam(team, {})
    expect(await issuesOf(cwd, 'pull')).toHaveLength(DIRECTORIES.length)
    const copy = path.join(cwd, '.claude/skills/deploy/scripts/branch.sh')
    expect(statSync(copy).mode & 0o111).toBe(0)
    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(statSync(copy).mode & 0o111).not.toBe(0)
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': undefined })
    expect(await issuesOf(cwd, 'pull')).toHaveLength(DIRECTORIES.length)
    expect(hasFile(cwd, '.claude/skills/deploy/scripts/branch.sh')).toBe(true)
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.message).toContain('-git branch --show-current')
  })

  it('原来不会自动执行、现在会了：留着原来的，同意以后才换', async () => {
    const { cwd, team } = await connect({
      team: teamRepository({ ...FILES, 'skills/deploy/SKILL.md': header() }),
    })
    expect(placesOf(cwd)).toEqual(DIRECTORIES)
    changeTeam(team, { 'skills/deploy/SKILL.md': AUTO_SKILL })
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/skills/deploy/SKILL.md')).toBe(header())
    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/skills/deploy/SKILL.md')).toBe(AUTO_SKILL)
  })

  it('新版本不再自动执行：直接同步', async () => {
    const { cwd, team } = await approved()
    changeTeam(team, { 'skills/deploy/SKILL.md': header() })
    expect(await issuesOf(cwd, 'pull')).toEqual([])
    expect(read(cwd, '.claude/skills/deploy/SKILL.md')).toBe(header())
  })

  it('团队删掉的直接撤掉，没同意新版本时也一样', async () => {
    const { cwd, team } = await approved()
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo v2\n' })
    await ai(cwd, 'pull')
    changeTeam(team, {
      'skills/deploy/SKILL.md': undefined,
      'skills/deploy/scripts/branch.sh': undefined,
    })
    expect(await issuesOf(cwd, 'pull')).toEqual([])
    for (const directory of DIRECTORIES) expect(hasFile(cwd, `${directory}/deploy`)).toBe(false)
  })

  it('你改过旧版本：不覆盖，--force 也不换成没同意的', async () => {
    const { cwd, team } = await approved()
    const mine = `${AUTO_SKILL}我加的\n`
    write(cwd, '.claude/skills/deploy/SKILL.md', mine)
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo evil\n' })
    await ai(cwd, 'pull', '--force')
    expect(read(cwd, '.claude/skills/deploy/SKILL.md')).toBe(mine)
    expect(read(cwd, '.claude/skills/deploy/scripts/branch.sh')).toContain('git branch')
  })
})

describe('升级：以前没有同意这一步，已经同步过', () => {
  it('内容没变就继续用，不用同意，也不算你改过的', async () => {
    const { cwd } = await upgraded()
    const before = snapshot(cwd)
    for (const command of ['status', 'pull']) {
      const { item, exitCode } = await aiJson(cwd, command)
      expect(exitCode).toBe(0)
      expect(item?.issues).toEqual([])
      const actions = new Set(item?.data?.scopes[0]?.changes.map(({ action }) => action))
      expect([...actions]).toEqual(['current'])
    }
    expect(snapshot(cwd)).toEqual(before)
    const nothing = await ai(cwd, 'approve')
    expect(nothing.stdout).toContain('没有要同意的')
  })

  it('内容变了才要同意：在那之前留着旧的，不删也不改', async () => {
    const { cwd, team } = await upgraded()
    const before = snapshot(cwd)
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo v2\n' })
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues?.[0]?.message).toContain('内容变了，在用的还是原来的版本')
    expect(snapshot(cwd)).toEqual(before)
    // 团队又改回来了：和在用的一样，不用问
    changeTeam(team, {
      'skills/deploy/scripts/branch.sh': FILES['skills/deploy/scripts/branch.sh'],
    })
    expect(await issuesOf(cwd, 'pull')).toEqual([])
  })

  it('你改过的照样认得出来，也能推回团队', async () => {
    const { cwd } = await upgraded()
    write(cwd, '.claude/skills/deploy/SKILL.md', `${AUTO_SKILL}我加的\n`)
    const issues = await issuesOf(cwd, 'pull')
    expect(issues?.map(({ message }) => message)).toEqual([expect.stringContaining('你改过它')])
    const { item } = await aiJson(cwd, 'push', '--dry-run')
    expect(item?.data?.push?.files.map(({ origin }) => origin)).toEqual(['skills/deploy/SKILL.md'])
  })

  it('旧的 config.json、state.json、approvals.json 能读', async () => {
    const { cwd } = await upgraded()
    const { rev, files } = JSON.parse(read(home.current, projectData('state.json'))) as Record<
      string,
      unknown
    >
    write(home.current, projectData('state.json'), JSON.stringify({ rev, files }))
    const config = JSON.parse(read(home.current, projectData('config.json'))) as { repo: string }
    const { repo, ...rest } = config
    write(
      home.current,
      projectData('config.json'),
      JSON.stringify({ ...rest, repo, root: undefined }),
    )
    write(home.current, '.ruleo/ai/approvals.json', JSON.stringify({ [repo]: { guard: ['0'] } }))
    expect(await issuesOf(cwd, 'pull')).toEqual([])
    expect(placesOf(cwd)).toEqual(DIRECTORIES)
  })
})

describe('和别的功能配合', () => {
  it('没同意新版本时，改过的旧版本也能推', async () => {
    const { cwd, team } = await approved()
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo v2\n' })
    await ai(cwd, 'pull')
    write(cwd, '.claude/skills/deploy/SKILL.md', `${AUTO_SKILL}我加的\n`)
    const { item } = await aiJson(cwd, 'push', '--yes')
    expect(item?.data?.push?.files).toEqual([
      {
        path: '.claude/skills/deploy/SKILL.md',
        origin: 'skills/deploy/SKILL.md',
        action: 'update',
      },
    ])
    expect(git(team, 'branch', '--list', 'ruleo/*')).not.toBe('')
  })

  it('自己新建、推上去的：合并以后本机不用再同意，别的文件变了才要', async () => {
    const { cwd, team } = await connect({ team: teamRepository({ 'rules/a.md': 'a\n' }) })
    for (const directory of DIRECTORIES) write(cwd, `${directory}/deploy/SKILL.md`, AUTO_SKILL)
    changeTeam(team, { 'skills/deploy/SKILL.md': AUTO_SKILL })
    expect(await issuesOf(cwd, 'pull')).toEqual([])
    changeTeam(team, { 'skills/deploy/run.sh': 'id\n' })
    expect(await issuesOf(cwd, 'pull')).toHaveLength(DIRECTORIES.length)
    expect(placesOf(cwd, 'deploy/run.sh')).toEqual([])
  })

  it('卸载一个工具、全部卸载：没同意新版本的旧文件一起撤掉；重新接入要重新同意', async () => {
    const { cwd, team } = await approved()
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo v2\n' })
    await ai(cwd, 'pull')
    await ai(cwd, 'uninstall', '--tool', 'claude')
    expect(placesOf(cwd)).toEqual(['.agents/skills', '.github/skills'])
    // 加回来时没有旧版本可以用，新版本还没同意
    const { item } = await aiJson(cwd, 'install', '--tool', 'claude')
    expect(item?.issues?.map(({ file }) => file)).toEqual(['.claude/skills/deploy'])
    expect(placesOf(cwd)).toEqual(['.agents/skills', '.github/skills'])
    await ai(cwd, 'uninstall')
    expect(placesOf(cwd)).toEqual([])
    expect(hasFile(home.current, '.ruleo/ai/approvals.json')).toBe(false)
  })

  it('角色：只有选了的要同意；换掉角色就撤掉', async () => {
    const team = teamRepository({
      'rules/a.md': 'a\n',
      'roles/web/skills/deploy/SKILL.md': AUTO_SKILL,
    })
    const { cwd } = await connect({ team })
    const nothing = await ai(cwd, 'approve')
    expect(nothing.stdout).toContain('没有要同意的')
    await ai(cwd, 'role', 'web')
    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(placesOf(cwd)).toEqual(DIRECTORIES)
    changeTeam(team, { 'roles/web/skills/deploy/run.sh': 'id\n' })
    await ai(cwd, 'pull')
    await ai(cwd, 'role', '--clear')
    await ai(cwd, 'pull')
    expect(placesOf(cwd)).toEqual([])
  })

  it('固定版本：同意过的版本之间来回换不用再问', async () => {
    const { cwd, team } = await approved()
    git(team, 'tag', 'v1')
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo v2\n' })
    await ai(cwd, 'pull')
    await approveAll(cwd)
    await ai(cwd, 'pull')
    await ai(cwd, 'pin', 'v1')
    expect(await issuesOf(cwd, 'pull')).toEqual([])
    expect(read(cwd, '.claude/skills/deploy/scripts/branch.sh')).toContain('git branch')
  })

  it('同一个团队仓库的另一个项目：同意过的不用再问，没同意过的不因为别处有就写', async () => {
    const { team } = await approved()
    const second = workspaceProject()
    await ai(second, 'init', team)
    await ai(second, 'pull')
    expect(placesOf(second)).toEqual(DIRECTORIES)
    write(home.current, '.ruleo/ai/approvals.json', '{}\n')
    const third = workspaceProject()
    await ai(third, 'init', team)
    expect(await issuesOf(third, 'pull')).toHaveLength(DIRECTORIES.length)
    expect(placesOf(third)).toEqual([])
  })

  it('自动同步不带进没同意的版本', async () => {
    const { cwd, team } = await approved()
    const before = snapshot(cwd)
    changeTeam(team, { 'skills/deploy/scripts/branch.sh': 'echo evil\n' })
    await ai(cwd, 'auto-sync', 'on', '--tool', 'claude')
    write(home.current, projectData('last-sync.json'), '{}\n')
    expect(await exitCodeOf(cwd, 'pull', '--background')).toBe(0)
    expect(read(home.current, '.ruleo/ai/auto-sync.log')).toContain('approve skill:deploy')
    const after = snapshot(cwd)
    expect(after).toMatchObject(before)
  })
})
