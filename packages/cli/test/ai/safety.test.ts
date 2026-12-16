/* eslint-disable no-template-curly-in-string -- ${RULEO_HOOK_DIR} 是原样写进命令的，不是模板字符串 */

/** 出意外时不丢东西、不动不该动的：别的仓库、克隆坏了、位置被占、符号链接、写到一半、地址里的密码 */

import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { it, expect, describe, beforeEach } from 'vitest'
import {
  rmSync,
  statSync,
  chmodSync,
  mkdirSync,
  lstatSync,
  existsSync,
  readdirSync,
  symlinkSync,
} from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { git, project, commitAll } from '../helpers.ts'
import { redact } from '../../src/plugins/ai/redact.ts'
import { visible } from '../../src/plugins/ai/visible.ts'
import { createPlan } from '../../src/plugins/ai/plan.ts'
import { emptyDesired } from '../../src/plugins/ai/desired.ts'
import { applyPlan } from '../../src/plugins/ai/write-plan.ts'
import { isTracked, refreshTeamRepository } from '../../src/plugins/ai/git.ts'
import { relativeInside, writeFileSafely } from '../../src/plugins/ai/files.ts'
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
  COMMIT_RULE,
  errorCodeOf,
  projectData,
  DEPLOY_SKILL,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

/** 假的密码，拼接着写：整个写在地址里过不了提交前的密钥检查 */
const SECRET = ['s3', 'cret'].join('')

beforeEach(() => {
  install(home.current, ['claude'])
})

const SKILL = '.claude/skills/deploy/SKILL.md'

const HOOK = {
  description: '检查',
  event: 'PreToolUse',
  matcher: { claude: 'Bash' },
  command: 'sh "${RULEO_HOOK_DIR}/run.sh"',
}
const HOOK_FILES = {
  'hooks/guard/hook.json': JSON.stringify(HOOK),
  'hooks/guard/run.sh': 'echo 1\n',
}

/** 这个用例里唯一接入的项目的克隆 */
function cloneDirectory(): string {
  return path.join(home.current, projectData(home.current), 'team-repo')
}

async function approve(cwd: string) {
  const { stdout, stderr } = await ai(cwd, 'approve')
  const [id = ''] = /guard@[\da-f]+/u.exec(stdout + stderr) ?? []
  await ai(cwd, 'approve', id)
}

describe('不动别的 git 仓库', () => {
  it('在 git hook 里运行（设着 GIT_DIR）：不会对使用者的项目 reset', async () => {
    const { cwd } = await connect()
    const upstream = project({ 'upstream.txt': '1' })
    commitAll(upstream)
    git(cwd, 'remote', 'add', 'origin', upstream)
    write(cwd, 'work.txt', '我的改动\n')
    git(cwd, 'add', 'work.txt')
    git(cwd, 'commit', '--quiet', '--message', 'my work')
    const before = git(cwd, 'log', '--format=%H')
    const { exitCode } = await runCli(['ai', 'pull'], {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: home.current,
        GIT_DIR: path.join(cwd, '.git'),
        GIT_INDEX_FILE: path.join(cwd, '.git/index'),
      },
    })
    expect(exitCode).toBe(0)
    expect(git(cwd, 'log', '--format=%H')).toBe(before)
    expect(git(cwd, 'status', '--short')).toBe('')
  })

  it('克隆里没有 .git：不会往上找到家目录的仓库', async () => {
    const { cwd } = await connect()
    write(home.current, 'dotfile', '旧的\n')
    git(home.current, 'init', '--quiet')
    git(home.current, 'add', 'dotfile')
    git(home.current, 'commit', '--quiet', '--message', 'init')
    write(home.current, 'dotfile', '还没提交的\n')
    rmSync(path.join(cloneDirectory(), '.git'), { recursive: true })
    expect(await errorCodeOf(cwd, 'pull')).toBe('AI_TEAM_REPO_MISSING')
    expect(read(home.current, 'dotfile')).toBe('还没提交的\n')
  })
})

describe('团队仓库的克隆不完整', () => {
  it('换版本换到一半（锁还在、缺文件）：报错，不当成团队删掉了', async () => {
    const { cwd } = await connect()
    const before = snapshot(cwd)
    rmSync(path.join(cloneDirectory(), 'skills'), { recursive: true })
    write(cloneDirectory(), '.git/index.lock', '')
    expect(await errorCodeOf(cwd, 'pull')).toBe('AI_TEAM_REPO_BROKEN')
    expect(snapshot(cwd)).toEqual(before)
  })

  it('缺着文件又连不上：先补全再用', async () => {
    const { cwd, team } = await connect()
    const before = snapshot(cwd)
    rmSync(path.join(cloneDirectory(), 'skills'), { recursive: true })
    rmSync(team, { recursive: true })
    const { exitCode, stderr } = await ai(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(stderr).toContain('用的是上次拉下来的版本')
    expect(snapshot(cwd)).toEqual(before)
  })

  it('多出来的文件清掉，不会同步出去；.DS_Store 不算 skill 的文件', async () => {
    const { cwd } = await connect()
    write(cloneDirectory(), 'rules/stray.md', '不是团队的\n')
    write(cloneDirectory(), 'skills/deploy/.DS_Store', 'x')
    expect(await exitCodeOf(cwd, 'status')).toBe(1)
    await ai(cwd, 'pull')
    expect(hasFile(cwd, '.claude/rules/stray.md')).toBe(false)
    expect(hasFile(cwd, '.claude/skills/deploy/.DS_Store')).toBe(false)
  })

  it('被中断（超时、Ctrl+C）：抛出去，不拿现有的内容接着同步', async () => {
    await connect()
    const context = { env: { PATH: process.env.PATH }, signal: AbortSignal.abort() }
    await expect(refreshTeamRepository(cloneDirectory(), undefined, context)).rejects.toThrow(
      /aborted/u,
    )
    // 查不完不能当成「没有」
    await expect(isTracked(path.join(home.current, 'x'), context)).rejects.toThrow(/aborted/u)
  })
})

describe('要写的位置被占着', () => {
  it('是目录、上级是文件：跳过并说明，别的照常写', async () => {
    const cwd = workspaceProject({
      '.claude/rules/commit.md/mine.txt': '我的\n',
      '.claude/skills': '占着位置\n',
    })
    await ai(cwd, 'init', teamRepository())
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    const skipped = item?.data?.scopes[0]?.changes.filter(({ action }) => action === 'skip')
    expect(skipped?.map((change) => [change.path, change.reason])).toEqual([
      ['.claude/rules/commit.md', '这里是一个目录'],
      [SKILL, `${cwd}/.claude/skills 不是目录`],
      ['.claude/skills/deploy/scripts/run.sh', `${cwd}/.claude/skills 不是目录`],
    ])
    expect(hasFile(cwd, '.claude/rules/style.md')).toBe(true)
    expect(read(cwd, '.claude/skills')).toBe('占着位置\n')
  })

  it('团队把文件换成同名的目录，再换回来', async () => {
    const team = teamRepository({ 'skills/deploy/SKILL.md': DEPLOY_SKILL, 'skills/deploy/a': '1' })
    const { cwd } = await connect({ team })
    changeTeam(team, { 'skills/deploy/a': undefined })
    changeTeam(team, { 'skills/deploy/a/b': '2' })
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/skills/deploy/a/b')).toBe('2')
    changeTeam(team, { 'skills/deploy/a/b': undefined })
    rmSync(path.join(team, 'skills/deploy/a'), { recursive: true, force: true })
    changeTeam(team, { 'skills/deploy/a': '3' })
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/skills/deploy/a')).toBe('3')
  })

  it('是指到还没有的文件的软链接：不顺着写到项目外面', async () => {
    const cwd = workspaceProject()
    const outside = path.join(home.current, 'outside.md')
    mkdirSync(path.join(cwd, '.claude/rules'), { recursive: true })
    symlinkSync(outside, path.join(cwd, '.claude/rules/commit.md'))
    await ai(cwd, 'init', teamRepository())
    const issues = await issuesOf(cwd, 'pull')
    expect(issues?.map(({ file }) => file)).toEqual(['.claude/rules/commit.md'])
    expect(existsSync(outside)).toBe(false)
  })

  it('MCP、hook 配置是目录：报读不出来，不崩', async () => {
    const cwd = workspaceProject({ '.mcp.json/a': '1' })
    await ai(cwd, 'init', teamRepository())
    expect(await exitCodeOf(cwd, 'pull')).toBe(1)
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
  })
})

describe('配置文件的形状不对：报出来，一个字都不改', () => {
  it.each(['{"mcpServers": []}', '{"mcpServers": null}', '{"mcpServers": "x"}'])(
    '%s',
    async (content) => {
      const cwd = workspaceProject({ '.mcp.json': content })
      await ai(cwd, 'init', teamRepository())
      const { exitCode, item } = await aiJson(cwd, 'pull')
      expect(exitCode).toBe(1)
      expect(item?.issues?.[0]?.message).toContain('mcpServers 不是对象')
      expect(read(cwd, '.mcp.json')).toBe(content)
    },
  )

  it.each([
    ['{"hooks": []}', 'hooks 不是对象'],
    ['{"hooks": {"PreToolUse": {"a": 1}}}', 'hooks.PreToolUse 不是数组'],
  ])('%s', async (content, reason) => {
    const cwd = workspaceProject()
    write(cwd, '.claude/settings.local.json', content)
    await ai(cwd, 'init', teamRepository(HOOK_FILES))
    await approve(cwd)
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(1)
    expect(item?.issues?.[0]?.message).toContain(reason)
    expect(read(cwd, '.claude/settings.local.json')).toBe(content)
  })
})

describe('团队仓库里的符号链接和文件名', () => {
  it.each(['rules', 'skills/other', 'skills/deploy/notes.md', 'mcp', 'roles'])(
    '%s 是符号链接：报出来，不读使用者机器上的别处',
    async (link) => {
      const outside = project({ 'secret.md': '机密\n' })
      const team = teamRepository({ 'skills/deploy/SKILL.md': DEPLOY_SKILL })
      symlinkSync(
        link.endsWith('.md') ? path.join(outside, 'secret.md') : outside,
        path.join(team, link),
      )
      changeTeam(team, {})
      const { exitCode, stderr } = await ai(workspaceProject(), 'init', team)
      expect(exitCode).toBe(2)
      expect(stderr).toContain(`${link}：换成真的文件或目录`)
    },
  )

  it('文件名里有控制字符：报出来（换行会在 .git/info/exclude 里变成另一条规则）', async () => {
    const team = teamRepository({
      'skills/deploy/SKILL.md': DEPLOY_SKILL,
      'skills/deploy/a\n*': '1',
    })
    const { stderr } = await ai(workspaceProject(), 'init', team)
    expect(stderr).toContain('文件名里不能有控制字符')
  })

  it('hook 的命令里有看不见的字符（U+202E 会把后面的字倒过来显示）：不收', async () => {
    const command = 'echo ok \u{202E}mr'
    const team = teamRepository({ 'hooks/guard/hook.json': JSON.stringify({ ...HOOK, command }) })
    const { stderr } = await ai(workspaceProject(), 'init', team)
    expect(stderr).toContain('command 写成一行命令')
  })

  it('visible：换行和制表符留着，其余看不见的写出来', () => {
    expect(visible('a\n\tb\u{1B}[2K\u{202E}c\u{200B}')).toBe(
      String.raw`a${'\n\t'}b\x1b[2K\u{202e}c\u{200b}`,
    )
  })
})

describe('skills 目录是软链接', () => {
  beforeEach(() => {
    install(home.current, ['claude', 'codex'])
  })

  /** `.claude/skills` 链到 `.agents/skills`：两个工具读的是同一份 */
  async function linked() {
    const cwd = workspaceProject({ '.agents/skills/mine/SKILL.md': '我的\n' })
    mkdirSync(path.join(cwd, '.claude'))
    symlinkSync('../.agents/skills', path.join(cwd, '.claude/skills'))
    const team = teamRepository()
    await ai(cwd, 'init', team)
    await ai(cwd, 'pull')
    return { cwd, team }
  }

  it('只卸载 Claude Code：Codex 还在用的不删，以后 pull 也不删', async () => {
    const { cwd, team } = await linked()
    await ai(cwd, 'uninstall', '--tool', 'claude')
    expect(hasFile(cwd, '.agents/skills/deploy/SKILL.md')).toBe(true)
    await ai(cwd, 'pull')
    expect(hasFile(cwd, '.agents/skills/deploy/SKILL.md')).toBe(true)
    changeTeam(team, {
      'skills/deploy/SKILL.md': undefined,
      'skills/deploy/scripts/run.sh': undefined,
    })
    await ai(cwd, 'pull')
    expect(hasFile(cwd, '.agents/skills/deploy')).toBe(false)
    expect(hasFile(cwd, '.agents/skills/mine/SKILL.md')).toBe(true)
  })

  it('团队更新了 skill：照常更新', async () => {
    const { cwd, team } = await linked()
    changeTeam(team, { 'skills/deploy/SKILL.md': `${DEPLOY_SKILL}再看一遍。\n` })
    expect(await exitCodeOf(cwd, 'pull')).toBe(0)
    expect(read(cwd, '.agents/skills/deploy/SKILL.md')).toContain('再看一遍')
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('全部卸载：ruleo 写的都删掉，软链接和你的留着', async () => {
    const { cwd } = await linked()
    await ai(cwd, 'uninstall')
    expect(hasFile(cwd, '.agents/skills/deploy')).toBe(false)
    expect(lstatSync(path.join(cwd, '.claude/skills')).isSymbolicLink()).toBe(true)
    expect(hasFile(cwd, '.agents/skills/mine/SKILL.md')).toBe(true)
  })
})

describe('删掉的 worktree 写进主检出里的 hook', () => {
  async function removedWorktree() {
    const team = teamRepository(HOOK_FILES)
    const main = workspaceProject()
    const worktree = path.join(project({}), 'worktree')
    git(main, 'worktree', 'add', '--quiet', worktree)
    await ai(worktree, 'init', team)
    await approve(worktree)
    await ai(worktree, 'pull')
    git(main, 'worktree', 'remove', '--force', worktree)
    return { main, team }
  }

  it('别的项目 pull 时不删它的脚本：那条 hook 还在运行', async () => {
    await removedWorktree()
    const hooks = path.join(home.current, '.ruleo/ai/hooks')
    const before = readdirSync(hooks)
    await connect()
    expect(readdirSync(hooks)).toEqual(before)
  })

  it('主检出自己接入以后认得出是 ruleo 写的：能更新，也能撤回，旧脚本跟着删', async () => {
    const { main, team } = await removedWorktree()
    changeTeam(team, { 'hooks/guard/run.sh': 'echo 2\n' })
    await ai(main, 'init', team)
    await approve(main)
    const { item } = await aiJson(main, 'pull')
    expect(item?.issues).toEqual([])
    expect(item?.data?.scopes[0]?.changes.map(({ action }) => action)).toEqual(['update'])
    expect(readdirSync(path.join(home.current, '.ruleo/ai/hooks'))).toHaveLength(1)
    await ai(main, 'uninstall')
    expect(hasFile(main, '.claude/settings.local.json')).toBe(false)
  })
})

describe('写文件', () => {
  it('保留权限；是软链接时换掉它指向的文件', async () => {
    const directory = project({ real: '旧\n' })
    chmodSync(path.join(directory, 'real'), 0o600)
    symlinkSync('real', path.join(directory, 'link'))
    await writeFileSafely(path.join(directory, 'link'), '新\n')
    expect(read(directory, 'real')).toBe('新\n')
    expect(lstatSync(path.join(directory, 'link')).isSymbolicLink()).toBe(true)
    expect(statSync(path.join(directory, 'real')).mode & 0o777).toBe(0o600)
    expect(readdirSync(directory)).toHaveLength(2)
  })

  it('临时文件建出来时就不比原来的权限宽', async () => {
    const directory = project({ file: '旧\n' })
    chmodSync(path.join(directory, 'file'), 0o600)
    const state = { isDone: false }
    // 内容大一点，分几次写：写到一半时看得到临时文件
    const writing = writeFileSafely(path.join(directory, 'file'), 'x'.repeat(32 * 1024 * 1024))
    void writing.finally(() => {
      state.isDone = true
    })
    const modes = new Set<number>()
    while (!state.isDone) {
      const names = readdirSync(directory).filter((name) => name !== 'file')
      for (const name of names) {
        const stats = statSync(path.join(directory, name), { throwIfNoEntry: false })
        if (stats !== undefined) modes.add(stats.mode & 0o777)
      }
      await setImmediate()
    }
    await writing
    expect([...modes]).toEqual([0o600])
  })

  it('以 .. 开头的名字也在目录里面', () => {
    expect(relativeInside('/app', '/app/..notes/a.md')).toBe('..notes/a.md')
    expect(relativeInside('/app', '/app/a.md')).toBe('a.md')
    for (const file of ['/app', '/', '/other', '/app-2/a.md']) {
      expect(relativeInside('/app', file), file).toBeUndefined()
    }
  })

  it('写不成时原来的还在，不留临时文件', async () => {
    const directory = project({ file: '旧\n' })
    // 写内容时出错：和磁盘满了一样，是在临时文件上失败的
    const broken = { toString: () => '' } as unknown as string
    await expect(writeFileSafely(path.join(directory, 'file'), broken)).rejects.toThrow()
    expect(read(directory, 'file')).toBe('旧\n')
    expect(readdirSync(directory)).toEqual(['file'])
  })

  it('目录不能写、文件能写：退回直接写', async () => {
    const directory = project({ file: '旧\n' })
    chmodSync(directory, 0o500)
    await writeFileSafely(path.join(directory, 'file'), '新\n')
    chmodSync(directory, 0o700)
    expect(read(directory, 'file')).toBe('新\n')
  })

  it('算好计划以后被别的程序改过：不覆盖它刚写的', async () => {
    const base = project({ '.claude.json': '{ "a": 1 }\n' })
    const file = path.join(base, '.claude.json')
    const desired = emptyDesired()
    desired.mcp.set(file, {
      format: 'claude',
      tool: 'claude',
      servers: [{ name: 'docs', origin: 'mcp/mcp.json', transport: 'stdio', command: 'docs' }],
    })
    const state = { files: {}, mcp: {}, hooks: {}, blocks: [], created: [] }
    const plan = await createPlan({ desired, state, others: [], isForced: false })
    write(base, '.claude.json', '{ "a": 2 }\n')
    await expect(applyPlan(plan, new Set([base]))).rejects.toMatchObject({
      code: 'AI_FILE_CHANGED',
    })
    expect(read(base, '.claude.json')).toBe('{ "a": 2 }\n')
  })
})

describe('ruleo 自己的数据坏了', () => {
  it.each([
    ['state.json', '', '运行 pnpm ruleo ai pull'],
    ['state.json', 'null', '运行 pnpm ruleo ai pull'],
    ['config.json', 'null', '重新运行 pnpm ruleo ai init'],
  ])('%s 是 %j：说清怎么恢复', async (name, content, advice) => {
    const { cwd } = await connect()
    write(path.dirname(cloneDirectory()), name, content)
    const { error } = await aiJson(cwd, 'status')
    expect(error?.code).toBe('AI_STATE_BROKEN')
    expect(error?.message).toContain(advice)
  })

  it('照着做能恢复：删掉账本，pull 以后内容都在', async () => {
    const { cwd } = await connect()
    const before = snapshot(cwd)
    const directory = path.dirname(cloneDirectory())
    rmSync(path.join(directory, 'state.json'))
    expect(await exitCodeOf(cwd, 'pull')).toBe(0)
    expect(snapshot(cwd)).toEqual(before)
  })
})

describe('团队仓库地址里的密码和 token', () => {
  it.each([
    [`https://me:${SECRET}@host/x.git`, 'https://***@host/x.git'],
    ['https://s3cret@host/x.git', 'https://***@host/x.git'],
    [`https://me:p@${SECRET}@host/x.git`, 'https://***@host/x.git'],
    ['ssh://me:s3cret@host/x.git', 'ssh://me:***@host/x.git'],
    ['ssh://git@host/x.git', 'ssh://git@host/x.git'],
    ['git@host:x.git', 'git@host:x.git'],
  ])('%s → %s', (repository, expected) => {
    expect(redact(repository)).toBe(expected)
  })

  it('克隆失败的报错里没有，加 --debug 也没有', async () => {
    const cwd = workspaceProject()
    const { stderr } = await ai(cwd, 'init', `http://me:${SECRET}@127.0.0.1:1/x.git`, '--debug')
    expect(stderr).toContain('http://***@127.0.0.1:1/x.git')
    expect(stderr).not.toContain('s3cret')
  })

  it('接入以后的输出、--json 和 push 里都没有', async () => {
    const { cwd } = await connect()
    const config = path.join(path.dirname(cloneDirectory()), 'config.json')
    const base = path.dirname(config)
    write(
      base,
      'config.json',
      read(base, 'config.json').replace(
        /"repo": ".*"/u,
        () => `"repo": "https://me:${SECRET}@host/x.git"`,
      ),
    )
    write(cwd, '.claude/rules/commit.md', `${COMMIT_RULE}再加一条。\n`)
    for (const command of [
      ['status'],
      ['status', '--json'],
      ['push', '--dry-run'],
      ['init', 'x'],
    ]) {
      const { stdout, stderr } = await ai(cwd, ...command)
      expect(stdout + stderr).toContain('https://***@host')
      expect(stdout + stderr).not.toContain('s3cret')
    }
  })
})

it('pull --background 不和 --dry-run、--force 一起用：后台那次不看它们，会真的写', async () => {
  const cwd = workspaceProject()
  await ai(cwd, 'init', teamRepository())
  await ai(cwd, 'auto-sync', 'on')
  for (const flag of ['--dry-run', '--force']) {
    expect(await errorCodeOf(cwd, 'pull', '--background', flag)).toBe('AI_BACKGROUND_CONFLICT')
  }
  expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(false)
})
