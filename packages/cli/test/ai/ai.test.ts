/* eslint-disable no-template-curly-in-string -- MCP 配置里的 ${变量} 是原样写进文件的占位符，不是模板字符串 */

/**
 * ruleo ai 端到端：临时家目录里装上工具，真实的团队仓库（init 真实克隆、pull 真实拉取），
 * 真实的项目仓库（看 .git/info/exclude），在进程内运行 CLI。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { rmSync, chmodSync, readdirSync } from 'node:fs'

import type { ToolId } from '../../src/plugins/ai/tools.ts'
import type { AiState } from '../../src/plugins/ai/state.ts'

import { git, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'
import { hashOf } from '../../src/plugins/ai/ledger.ts'
import { TOOL_IDS } from '../../src/plugins/ai/tools.ts'
import {
  ai,
  MCP,
  read,
  write,
  aiJson,
  hasFile,
  install,
  useHome,
  issuesOf,
  exitCodeOf,
  changeTeam,
  STYLE_RULE,
  errorCodeOf,
  COMMIT_RULE,
  projectData,
  DEPLOY_SKILL,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

const CODEX_TOML = [
  '[mcp_servers.docs]',
  'command = "npx"',
  'args = ["-y", "docs-mcp"]',
  '',
  '[mcp_servers.docs.env]',
  'TOKEN = "${DOCS_TOKEN}"',
  '',
].join('\n')

/**
 * 每个工具把团队的规则、skill、MCP 写到项目里的哪个文件（`undefined`：这个工具没有这一类）。
 * 按 ToolId 列全：新增工具时这里少一项，类型检查就会报，补上以后在下面的用例里加它写成什么样
 */
const WRITTEN: Record<ToolId, Record<'mcp' | 'rule' | 'skill', string | undefined>> = {
  claude: {
    rule: '.claude/rules/commit.md',
    skill: '.claude/skills/deploy/SKILL.md',
    mcp: '.mcp.json',
  },
  cursor: { rule: '.cursor/rules/commit.mdc', skill: undefined, mcp: '.cursor/mcp.json' },
  copilot: {
    rule: '.github/instructions/commit.instructions.md',
    skill: '.github/skills/deploy/SKILL.md',
    mcp: '.github/mcp.json',
  },
  codex: { rule: 'AGENTS.md', skill: '.agents/skills/deploy/SKILL.md', mcp: '.codex/config.toml' },
  antigravity: {
    rule: '.agents/rules/commit.md',
    skill: '.agents/skills/deploy/SKILL.md',
    mcp: '.agents/mcp_config.json',
  },
}

/** 接入并同步一次，返回项目和团队仓库 */
async function pulled(options: { team?: string; files?: Record<string, string> } = {}) {
  const team = options.team ?? teamRepository()
  const cwd = workspaceProject(options.files)
  expect(await exitCodeOf(cwd, 'init', team)).toBe(0)
  const pull = await ai(cwd, 'pull')
  expect(pull.exitCode, pull.stdout + pull.stderr).toBe(0)
  return { cwd, team, pull }
}

/** 把账本改成升级前的样子 */
function editLedger(file: string, edit: (state: AiState) => void): void {
  const state = JSON.parse(read(home.current, file)) as AiState
  edit(state)
  write(home.current, file, JSON.stringify(state))
}

describe('子命令', () => {
  it('帮助里列出全部子命令，只写 ai 时执行 status', async () => {
    const help = await runCli(['--help', '--json'], { cwd: workspaceProject() })
    const { commands } = JSON.parse(help.stdout) as {
      commands: { name: string; defaultSubcommand?: string; subcommands?: { name: string }[] }[]
    }
    const command = commands.find((item) => item.name === 'ai')
    expect(command?.defaultSubcommand).toBe('status')
    expect(command?.subcommands?.map((item) => item.name)).toEqual([
      'ai init',
      'ai pull',
      'ai status',
      'ai push',
      'ai approve',
      'ai auto-sync',
      'ai role',
      'ai pin',
      'ai unpin',
      'ai install',
      'ai uninstall',
    ])

    install(home.current, ['claude'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository())
    const { item } = await aiJson(cwd)
    expect([item?.name, item?.data?.action]).toEqual(['ai status', 'status'])
  })
})

describe('init', () => {
  it('克隆团队仓库、记下配置，不写任何工具的文件', async () => {
    install(home.current)
    const team = teamRepository()
    const cwd = workspaceProject()
    const { exitCode, stdout } = await ai(cwd, 'init', team)
    expect(exitCode).toBe(0)
    expect(stdout).toContain(`团队仓库 ${team}`)
    expect(stdout).toContain('工具 Claude Code、Cursor、GitHub Copilot、Codex、Antigravity')
    expect(stdout).toContain('pnpm ruleo ai pull')
    expect(hasFile(cwd, '.claude')).toBe(false)
    expect(hasFile(cwd, 'AGENTS.md')).toBe(false)
    const data = projectData(home.current)
    expect(path.basename(data)).toMatch(/^[\w-]+-[\da-f]{12}$/u)
    const config = JSON.parse(read(home.current, `${data}/config.json`)) as Record<string, unknown>
    expect(config).toEqual({ version: 1, scope: 'workspace', root: cwd, repo: team })
    expect(hasFile(home.current, `${data}/team-repo/rules/style.md`)).toBe(true)
  })

  it('本地路径记成绝对路径：从子目录写相对路径也行', async () => {
    const parent = project({})
    const team = teamRepository()
    const cwd = workspaceProject()
    const relative = path.relative(cwd, team)
    const { item } = await aiJson(cwd, 'init', relative)
    expect(item?.data?.scopes[0]?.repo).toBe(team)
    expect(parent).not.toBe(team)
  })

  it('已经接入过：报错，--force 才换', async () => {
    const cwd = workspaceProject()
    const first = teamRepository()
    await ai(cwd, 'init', first)
    const second = teamRepository({ 'rules/other.md': '别的\n' })
    const { exitCode, error } = await aiJson(cwd, 'init', second)
    expect(exitCode).toBe(2)
    expect(error?.code).toBe('AI_ALREADY_INITIALIZED')
    expect(error?.message).toMatch(/^要换成 .+ 就加上 --force 重新 init/u)
    const forced = await aiJson(cwd, 'init', second, '--force')
    expect(forced.exitCode).toBe(0)
    expect(forced.item?.data?.scopes[0]?.repo).toBe(second)
  })

  it('团队仓库写错了：一次报出全部问题，不接入', async () => {
    const cwd = workspaceProject()
    const team = teamRepository({
      'skills/broken/SKILL.md': '没有 frontmatter\n',
      'skills/empty/notes.md': '没有 SKILL.md\n',
      'mcp/mcp.json': JSON.stringify({
        servers: [
          { name: 'a b', transport: 'ws' },
          { name: 'x', transport: 'http' },
          { command: 'npx', tools: ['vim'] },
        ],
      }),
    })
    const { exitCode, error } = await aiJson(cwd, 'init', team)
    expect(exitCode).toBe(2)
    expect(error?.code).toBe('AI_TEAM_INVALID')
    const message = error?.message ?? ''
    expect(message.split('\n', 1)[0]).toMatch(/^在团队仓库里改好下面这些地方、提交以后重试/u)
    for (const expected of [
      'skills/broken/SKILL.md：在 frontmatter 里写上 name',
      'skills/broken/SKILL.md：在 frontmatter 里写上 description',
      'skills/empty/SKILL.md：每个 skill 目录里要有 SKILL.md',
      'servers[0]：name 只能用字母、数字、_ -',
      'servers[0]：transport 写 stdio、http 或 sse',
      'servers[1]：http 的服务要写 url',
      'servers[2]：name 只能用字母、数字、_ -',
      'servers[2]：tools 只能写 claude、cursor、copilot、codex、antigravity',
    ]) {
      expect(message).toContain(expected)
    }
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })

  it('仓库地址是空的（脚本里的变量没有值）：报错，不把当前项目当成团队仓库接入', async () => {
    const cwd = workspaceProject()
    for (const empty of ['', '  ']) {
      const { exitCode, error } = await aiJson(cwd, 'init', empty)
      expect(exitCode).toBe(2)
      expect(error?.code).toBe('AI_EMPTY_OPTION')
      expect(error?.message).toMatch(/^写上团队仓库的 git 地址或本地路径/u)
    }
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })

  it.each([
    [['init'], 'MISSING_ARGUMENT', /^缺少位置参数 <repo>：pnpm ruleo ai init <repo>/u],
    [
      ['init', 'x', '--tool', 'vim'],
      'INVALID_CHOICE',
      /^参数 --tool 只能是 claude、cursor、copilot、codex、antigravity/u,
    ],
    [['deploy'], 'UNKNOWN_SUBCOMMAND', /^ai 没有 deploy 这个子命令：可以写 init、pull、status/u],
    [['status', '--force'], 'UNKNOWN_OPTION', /^ai status 没有 --force 这个参数/u],
    [
      ['init', 'x', '--dry-run'],
      'UNKNOWN_OPTION',
      /^ai init 没有 --dry-run 这个参数（它是 ai pull 的参数）/u,
    ],
    [['pull', 'x'], 'UNEXPECTED_ARGUMENT', /^ai pull 不接受「x」这样的位置参数/u],
    [['pull'], 'AI_NOT_INITIALIZED', /^先接入团队仓库：pnpm ruleo ai init/u],
    [['status', '--scope', 'user'], 'AI_NOT_INITIALIZED', /--scope user。$/u],
  ])('%j：%s', async (parameters, code, message) => {
    const { exitCode, error } = await aiJson(workspaceProject(), ...parameters)
    expect(exitCode).toBe(2)
    expect(error?.code).toBe(code)
    expect(error?.message).toMatch(message)
  })

  it('git 用的环境变量来自内核（Io），不直接读进程的', async () => {
    const argv = ['ai', '--json', 'init', teamRepository()]
    const { stdout } = await runCli(argv, {
      cwd: workspaceProject(),
      env: { HOME: home.current, PATH: project({}) },
    })
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: 'AI_GIT_NOT_FOUND' } })
  })

  it('仓库拉不下来：AI_CLONE_FAILED，第一句是改法', async () => {
    const missing = path.join(project({}), 'missing')
    const { exitCode, error } = await aiJson(workspaceProject(), 'init', `file://${missing}`)
    expect(exitCode).toBe(2)
    expect(error?.code).toBe('AI_CLONE_FAILED')
    expect(error?.message).toMatch(/^检查团队仓库的地址和访问权限后重试/u)
  })

  it('连不上（端口没人听）：第一句是检查网络和 VPN，说出连不上的 host', async () => {
    const { exitCode, error } = await aiJson(workspaceProject(), 'init', 'http://127.0.0.1:1/x.git')
    expect(exitCode).toBe(2)
    expect(error?.code).toBe('AI_CLONE_FAILED')
    expect(error?.message.split('\n')).toEqual([
      '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 127.0.0.1。',
      expect.stringMatching(/^git clone http:\/\/127\.0\.0\.1:1\/x\.git 失败了/u),
    ])
  })
})

describe('pull：写进各工具的项目目录', () => {
  it('规则、skills、MCP 按每个工具的格式写好', async () => {
    install(home.current)
    const { cwd, pull } = await pulled()

    for (const tool of TOOL_IDS) {
      const files = Object.values(WRITTEN[tool]).filter((file) => file !== undefined)
      for (const file of files) expect(hasFile(cwd, file), `${tool}：${file}`).toBe(true)
    }

    // 规则
    expect(read(cwd, '.claude/rules/style.md')).toBe(STYLE_RULE)
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
    expect(read(cwd, '.cursor/rules/style.mdc')).toBe(
      '---\nglobs: "src/**/*.ts"\nalwaysApply: false\n---\n\n工具函数用 es-toolkit。\n',
    )
    expect(read(cwd, '.github/instructions/commit.instructions.md')).toBe(
      '---\napplyTo: "**"\n---\n\n提交信息用 Conventional Commits。\n',
    )
    expect(read(cwd, '.agents/rules/commit.md')).toBe(
      '---\ntrigger: always_on\n---\n\n提交信息用 Conventional Commits。\n',
    )
    const agents = read(cwd, 'AGENTS.md')
    expect(agents).toContain('<!-- ruleo:ai:rules:start -->')
    expect(agents).toContain(
      '提交信息用 Conventional Commits。\n\nApplies to files matching: src/**/*.ts\n工具函数用 es-toolkit。',
    )

    // skills：Codex 和 Antigravity 共用 .agents/skills；Cursor 没有
    for (const directory of ['.claude/skills', '.github/skills', '.agents/skills']) {
      expect(read(cwd, `${directory}/deploy/SKILL.md`)).toBe(DEPLOY_SKILL)
      expect(read(cwd, `${directory}/deploy/scripts/run.sh`)).toBe('echo deploy\n')
    }
    expect(hasFile(cwd, '.cursor/skills')).toBe(false)

    // MCP：search 只给 Claude Code
    const [documentation, search] = MCP.servers
    expect(JSON.parse(read(cwd, '.mcp.json'))).toEqual({
      mcpServers: {
        docs: {
          type: 'stdio',
          command: documentation?.command,
          args: documentation?.args,
          env: documentation?.env,
        },
        search: { type: 'http', url: search?.url },
      },
    })
    expect(JSON.parse(read(cwd, '.cursor/mcp.json'))).toEqual({
      mcpServers: {
        docs: { command: 'npx', args: ['-y', 'docs-mcp'], env: { TOKEN: '${env:DOCS_TOKEN}' } },
      },
    })
    expect(JSON.parse(read(cwd, '.github/mcp.json'))).toEqual({
      mcpServers: {
        docs: {
          type: 'local',
          tools: ['*'],
          command: 'npx',
          args: ['-y', 'docs-mcp'],
          env: documentation?.env,
        },
      },
    })
    expect(read(cwd, '.codex/config.toml')).toBe(CODEX_TOML)

    expect(pull.stdout).toContain('新增 .claude/rules/commit.md')
    expect(pull.stdout).toContain('新增 .mcp.json docs')
    expect(pull.stdout).toContain('新增 AGENTS.md 里的团队规则\n')
  })

  it('写进去的文件都进 .git/info/exclude，git status 是干净的', async () => {
    install(home.current, ['claude', 'codex'])
    const { cwd } = await pulled()
    const exclude = read(cwd, '.git/info/exclude')
    const id = path.basename(projectData(home.current))
    expect(exclude).toContain(
      [
        `# [ruleo:ai:start ${id}]`,
        '/.agents/skills/deploy/SKILL.md',
        '/.agents/skills/deploy/scripts/run.sh',
        '/.claude/rules/commit.md',
        '/.claude/rules/style.md',
        '/.claude/skills/deploy/SKILL.md',
        '/.claude/skills/deploy/scripts/run.sh',
        '/.codex/config.toml',
        '/.mcp.json',
        '/AGENTS.md',
        `# [ruleo:ai:end ${id}]`,
      ].join('\n'),
    )
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it('项目在仓库的子目录里：exclude 的路径从仓库根目录算', async () => {
    install(home.current)
    const repository = workspaceProject({ 'web/package.json': '{ "name": "web" }\n' })
    const cwd = path.join(repository, 'web')
    await ai(cwd, 'init', teamRepository())
    await ai(cwd, 'pull')
    expect(read(repository, '.git/info/exclude')).toContain('\n/web/.claude/rules/commit.md\n')
    expect(git(repository, 'status', '--porcelain')).toBe('')
  })

  it('文件名里有 gitignore 的特殊字符：照样排除，不会多排除别的文件', async () => {
    install(home.current, ['claude'])
    const names = ['notes [draft].md', 'a*b.md', 'what?.md', '!important.md', '#1.md', '结尾空格 ']
    const team = teamRepository({
      'skills/deploy/SKILL.md': DEPLOY_SKILL,
      ...Object.fromEntries(names.map((name) => [`skills/deploy/${name}`, '内容\n'])),
    })
    const { cwd } = await pulled({ team })
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    write(cwd, '.claude/skills/deploy/axxb.md', '项目自己的\n')
    expect(git(cwd, 'status', '--porcelain', '-uall')).toContain('axxb.md')
  })

  it('几个 worktree 共用一个 exclude：各写各的一段，一个 uninstall 不影响另一个', async () => {
    install(home.current)
    const { cwd, team } = await pulled()
    const linked = path.join(project({}), 'linked')
    git(cwd, 'worktree', 'add', '--quiet', linked)
    await ai(linked, 'init', team, '--tool', 'claude')
    await ai(linked, 'pull')
    // 另一个 worktree 只选了一个工具，也不会把这边的挤掉
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    expect(git(linked, 'status', '--porcelain')).toBe('')

    await ai(linked, 'uninstall')
    expect(hasFile(linked, '.claude/rules/commit.md')).toBe(false)
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    await ai(cwd, 'uninstall')
    expect(read(cwd, '.git/info/exclude')).not.toContain('ruleo:ai')
  })

  it('再 pull 一次：什么都不改', async () => {
    install(home.current)
    const { cwd } = await pulled()
    const before = read(cwd, '.mcp.json') + read(cwd, 'AGENTS.md') + read(cwd, '.codex/config.toml')
    const again = await aiJson(cwd, 'pull')
    expect(again.exitCode).toBe(0)
    const actions = new Set(again.item?.data?.scopes[0]?.changes.map((change) => change.action))
    expect([...actions]).toEqual(['current'])
    expect(read(cwd, '.mcp.json') + read(cwd, 'AGENTS.md') + read(cwd, '.codex/config.toml')).toBe(
      before,
    )
    const text = await ai(cwd, 'pull')
    expect(text.stdout).toMatch(/已经是最新的（\d+ 处）/u)
  })

  it('只给装了的工具写，不替没装的建目录', async () => {
    install(home.current, ['claude'])
    const { cwd } = await pulled()
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
    for (const directory of ['.cursor', '.github', '.agents', '.codex', 'AGENTS.md']) {
      expect(hasFile(cwd, directory)).toBe(false)
    }
  })

  it('--tool 选的工具没装：警告并跳过', async () => {
    install(home.current, ['claude'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository(), '--tool', 'cursor', '--tool', 'claude')
    const { item, stderr } = await aiJson(cwd, 'pull')
    expect(item?.data?.scopes[0]).toMatchObject({ tools: ['claude'], missingTools: ['cursor'] })
    expect(stderr).toContain('Cursor 没装（没有 ~/.cursor），跳过')
    expect(hasFile(cwd, '.cursor')).toBe(false)
  })

  it('--dry-run：列出要改的，一个文件都不写', async () => {
    install(home.current)
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository())
    const { exitCode, stdout } = await ai(cwd, 'pull', '--dry-run')
    expect(exitCode).toBe(0)
    expect(stdout).toContain('要新增 .claude/rules/commit.md')
    expect(stdout).toContain('（--dry-run：没有改任何文件）')
    expect(hasFile(cwd, '.claude')).toBe(false)
    expect(read(cwd, '.git/info/exclude')).not.toContain('ruleo:ai')
  })
})

describe('pull：团队仓库变了', () => {
  it('更新、删除团队改了的；你改过的保留；删空的目录清掉', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd, team } = await pulled()
    write(cwd, '.claude/rules/commit.md', '我自己的版本\n')
    changeTeam(team, {
      'rules/commit.md': '提交信息写中文。\n',
      'rules/style.md': undefined,
      'skills/deploy/SKILL.md': undefined,
      'skills/deploy/scripts/run.sh': undefined,
    })
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(read(cwd, '.claude/rules/commit.md')).toBe('我自己的版本\n')
    expect(read(cwd, '.cursor/rules/commit.mdc')).toContain('提交信息写中文。')
    expect(hasFile(cwd, '.claude/rules/style.md')).toBe(false)
    expect(hasFile(cwd, '.cursor/rules/style.mdc')).toBe(false)
    expect(hasFile(cwd, '.claude/skills/deploy')).toBe(false)
    expect(hasFile(cwd, '.claude/skills')).toBe(true)
    expect(item?.issues).toEqual([
      {
        message:
          '要用团队的版本就删掉这个文件后重新运行 pnpm ruleo ai pull（或加 --force）：你改过它，ruleo 没有覆盖。',
        file: '.claude/rules/commit.md',
      },
    ])
    // 下次照样认得出是你改过的
    expect(await issuesOf(cwd, 'pull')).toHaveLength(1)
    // --force 用团队的版本
    await ai(cwd, 'pull', '--force')
    expect(read(cwd, '.claude/rules/commit.md')).toBe('提交信息写中文。\n')
  })

  it('删掉的副本下次 pull 时恢复', async () => {
    install(home.current, ['claude'])
    const { cwd } = await pulled()
    write(cwd, '.claude/rules/commit.md', '')
    rmSync(path.join(cwd, '.claude/rules/commit.md'))
    const status = await aiJson(cwd, 'status')
    expect(status.exitCode).toBe(1)
    expect(status.item?.data?.scopes[0]?.changes).toContainEqual(
      expect.objectContaining({ action: 'add', path: '.claude/rules/commit.md' }),
    )
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('团队删掉的文件你改过：留下，以后归你管', async () => {
    install(home.current, ['claude'])
    const { cwd, team } = await pulled()
    write(cwd, '.claude/rules/style.md', '改过\n')
    changeTeam(team, { 'rules/style.md': undefined })
    const { item } = await aiJson(cwd, 'pull')
    expect(read(cwd, '.claude/rules/style.md')).toBe('改过\n')
    expect(item?.issues?.[0]?.message).toMatch(/^不用了就自己删掉：团队仓库里已经没有这个文件/u)
    expect(await issuesOf(cwd, 'pull')).toEqual([])
  })

  it('同名的文件不是 ruleo 写的：跳过，--force 才覆盖', async () => {
    install(home.current, ['claude'])
    const cwd = workspaceProject({ '.claude/rules/commit.md': '项目自己的规则\n' })
    await ai(cwd, 'init', teamRepository())
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(read(cwd, '.claude/rules/commit.md')).toBe('项目自己的规则\n')
    expect(item?.issues?.[0]?.message).toMatch(/^改名或移走这个文件后重新运行 pnpm ruleo ai pull/u)
    // 不是 ruleo 写的不进 exclude
    expect(read(cwd, '.git/info/exclude')).not.toContain('/.claude/rules/commit.md')
    await ai(cwd, 'pull', '--force')
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
  })

  it('同名的文件恰好和团队的一样：还是项目自己的，不报冲突，也不记账、不排除、不删除', async () => {
    install(home.current, ['claude'])
    const { cwd, team } = await pulled({ files: { '.claude/rules/commit.md': COMMIT_RULE } })
    const { exitCode, item } = await aiJson(cwd, 'status')
    expect(exitCode).toBe(0)
    expect(item?.issues).toEqual([])
    expect(item?.data?.scopes[0]?.changes).toContainEqual(
      expect.objectContaining({ action: 'current', path: '.claude/rules/commit.md' }),
    )
    expect(read(cwd, '.git/info/exclude')).not.toContain('/.claude/rules/commit.md')
    // 团队改了：不是 ruleo 写的，跳过
    changeTeam(team, { 'rules/commit.md': '提交信息写中文。\n' })
    const issues = await issuesOf(cwd, 'pull')
    expect(issues?.[0]?.message).toMatch(/^改名或移走这个文件/u)
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
    await ai(cwd, 'uninstall')
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it('团队删掉一条规则：项目自己写的、内容一样的那份留着', async () => {
    install(home.current, ['claude'])
    const { cwd, team } = await pulled({ files: { '.claude/rules/commit.md': COMMIT_RULE } })
    changeTeam(team, { 'rules/commit.md': undefined })
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
  })

  it('--force 把内容一样的也认成 ruleo 的：以后更新、删除都归 ruleo', async () => {
    install(home.current, ['claude'])
    const { cwd } = await pulled({ files: { '.claude/rules/commit.md': COMMIT_RULE } })
    await ai(cwd, 'pull', '--force')
    await ai(cwd, 'uninstall')
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(false)
  })

  it('写到一半出错：已经写下去的还认得是 ruleo 的', async () => {
    install(home.current, ['claude'])
    // skills 目录不能写：规则写完以后，建 skill 的目录失败
    const cwd = workspaceProject({ '.claude/skills/mine/SKILL.md': '我的\n' })
    chmodSync(path.join(cwd, '.claude/skills'), 0o500)
    await ai(cwd, 'init', teamRepository())
    expect(await exitCodeOf(cwd, 'pull')).toBe(2)
    chmodSync(path.join(cwd, '.claude/skills'), 0o700)
    expect(read(cwd, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
    await ai(cwd, 'uninstall')
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(false)
  })

  it('团队仓库拉不下来：警告，用上次拉下来的版本', async () => {
    install(home.current, ['claude'])
    const { cwd, team } = await pulled()
    const { renameSync } = await import('node:fs')
    renameSync(team, `${team}-moved`)
    const { exitCode, stderr } = await ai(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(stderr).toContain('拉取团队仓库失败，用的是上次拉下来的版本')
    expect(stderr).not.toContain('VPN')
  })

  it('团队仓库连不上：警告里说检查网络和 VPN', async () => {
    install(home.current, ['claude'])
    const { cwd } = await pulled()
    const clone = path.join(home.current, projectData(home.current), 'team-repo')
    git(clone, 'remote', 'set-url', 'origin', 'http://127.0.0.1:1/x.git')
    const { exitCode, stderr } = await ai(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(stderr).toContain('拉取团队仓库失败，用的是上次拉下来的版本')
    expect(stderr).toContain('检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 127.0.0.1。')
  })
})

describe('pull：和项目里已有的文件共存', () => {
  it('AGENTS.md：区域加在末尾，规则删光以后原文原样回来', async () => {
    install(home.current, ['codex'])
    const original = '# 项目说明\n\n手写的内容。\n'
    const { cwd, team } = await pulled({ files: { 'AGENTS.md': original } })
    expect(read(cwd, 'AGENTS.md').startsWith(`${original}\n<!-- ruleo:ai:rules:start -->`)).toBe(
      true,
    )
    // 项目自己的 AGENTS.md 不是 ruleo 新建的，不进 exclude
    expect(read(cwd, '.git/info/exclude')).not.toContain('/AGENTS.md')
    changeTeam(team, { 'rules/style.md': undefined, 'rules/commit.md': undefined })
    await ai(cwd, 'pull')
    expect(read(cwd, 'AGENTS.md')).toBe(original)
  })

  it('AGENTS.md 里的标记坏了：不动它，退出码 1', async () => {
    install(home.current, ['codex'])
    const broken = '# 说明\n\n<!-- ruleo:ai:rules:start -->\n半截\n'
    const cwd = workspaceProject({ 'AGENTS.md': broken })
    await ai(cwd, 'init', teamRepository())
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(1)
    expect(read(cwd, 'AGENTS.md')).toBe(broken)
    expect(item?.issues?.[0]).toEqual({
      message:
        '手动修好或删掉 <!-- ruleo:ai:rules:start --> / <!-- ruleo:ai:rules:end --> 后重新运行 pnpm ruleo ai pull：这两个标记不成对，ruleo 没有改这个文件。',
      file: 'AGENTS.md',
    })
  })

  it('MCP 配置：别的键和条目留着，同名的条目不是 ruleo 写的就跳过', async () => {
    install(home.current, ['claude'])
    const existing = `${JSON.stringify(
      { mcpServers: { docs: { command: 'my-docs' }, mine: { command: 'a' } }, other: true },
      undefined,
      2,
    )}\n`
    const { cwd } = await pulled({ files: { '.mcp.json': existing } })
    const parsed = JSON.parse(read(cwd, '.mcp.json')) as {
      mcpServers: Record<string, unknown>
      other: boolean
    }
    expect(parsed.other).toBe(true)
    expect(parsed.mcpServers.docs).toEqual({ command: 'my-docs' })
    expect(parsed.mcpServers.mine).toEqual({ command: 'a' })
    expect(parsed.mcpServers.search).toEqual({ type: 'http', url: 'https://example.com/mcp' })
    await ai(cwd, 'uninstall')
    expect(read(cwd, '.mcp.json')).toBe(existing)
  })

  it('MCP 配置：同名的条目恰好和团队的一样，还是项目自己的，uninstall 不删', async () => {
    install(home.current, ['claude', 'codex'])
    const search = { type: 'http', url: 'https://example.com/mcp' }
    const json = `${JSON.stringify({ mcpServers: { search } }, undefined, 2)}\n`
    const { cwd } = await pulled({ files: { '.mcp.json': json, '.codex/config.toml': CODEX_TOML } })
    const { exitCode, item } = await aiJson(cwd, 'status')
    expect(exitCode).toBe(0)
    expect(item?.issues).toEqual([])
    await ai(cwd, 'uninstall')
    expect(read(cwd, '.mcp.json')).toBe(json)
    expect(read(cwd, '.codex/config.toml')).toBe(CODEX_TOML)
  })

  it('config.toml 里 mcp_servers 写成一行：加不进去，不动它，退出码 1', async () => {
    install(home.current, ['codex'])
    const own = 'mcp_servers = { mine = { command = "a" } }\n'
    const cwd = workspaceProject({ '.codex/config.toml': own })
    await ai(cwd, 'init', teamRepository())
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(1)
    expect(read(cwd, '.codex/config.toml')).toBe(own)
    expect(item?.issues?.[0]?.message).toMatch(
      /^修好这个文件的 TOML 后重新运行 pnpm ruleo ai pull/u,
    )
  })

  it('Codex 写不了的 ${变量}：写进去，并警告换成什么写法', async () => {
    install(home.current, ['claude', 'codex'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository())
    const { stderr } = await ai(cwd, 'pull')
    expect(stderr).toContain('Codex 不展开 ${变量}')
    expect(stderr).toContain('docs 的 env.TOKEN')
    // search 不发给 Codex，也没有变量
    expect(stderr).not.toContain('search')
  })

  it('MCP 配置读不出来：不动它，退出码 1', async () => {
    install(home.current, ['claude'])
    const cwd = workspaceProject({ '.mcp.json': '{ "mcpServers": ' })
    await ai(cwd, 'init', teamRepository())
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(1)
    expect(read(cwd, '.mcp.json')).toBe('{ "mcpServers": ')
    expect(item?.issues?.[0]?.message).toMatch(
      /^修好这个文件的 JSON 后重新运行 pnpm ruleo ai pull/u,
    )
  })

  it('Codex 的 config.toml：自己的设置逐字节不动', async () => {
    install(home.current, ['codex'])
    const own = 'model = "o3"\n\n[mcp_servers.mine]\ncommand = "a"\n'
    const { cwd } = await pulled({ files: { '.codex/config.toml': own } })
    expect(read(cwd, '.codex/config.toml')).toBe(`${own}\n${CODEX_TOML}`)
    await ai(cwd, 'uninstall')
    expect(read(cwd, '.codex/config.toml')).toBe(own)
  })
})

describe('Codex 不支持 SSE', () => {
  const FILE = '.codex/config.toml'
  const REMOTE = { name: 'legacy', url: 'https://example.com/sse' }
  const servers = (transport: string) => ({
    'mcp/mcp.json': JSON.stringify({
      servers: [
        { name: 'docs', command: 'npx' },
        { ...REMOTE, transport },
      ],
    }),
  })

  it('不写给它，警告是哪个服务、怎么改；别的工具照写', async () => {
    install(home.current, ['claude', 'codex'])
    const { cwd, pull } = await pulled({ team: teamRepository(servers('sse')) })
    expect(read(cwd, FILE)).toContain('[mcp_servers.docs]')
    expect(read(cwd, FILE)).not.toContain('legacy')
    expect(read(cwd, '.mcp.json')).toContain('"legacy"')
    expect(pull.stderr).toContain('Codex 不支持 sse，没有写 legacy')
    expect(pull.stderr).toContain('换成 stdio、http')
  })

  it('以前写进去的：pull 时去掉，不当成你改过的', async () => {
    install(home.current, ['codex'])
    // 升级前 sse 的服务和 http 写出来一样，都只有 url
    const team = teamRepository(servers('http'))
    const { cwd } = await pulled({ team })
    expect(read(cwd, FILE)).toContain('[mcp_servers.legacy]')
    changeTeam(team, servers('sse'))
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(item?.issues).toEqual([])
    expect(read(cwd, FILE)).not.toContain('legacy')
    expect(read(cwd, FILE)).toContain('[mcp_servers.docs]')
  })
})

describe('Antigravity 的 MCP', () => {
  const FILE = '.agents/mcp_config.json'
  const DOCS = { command: 'npx', args: ['-y', 'docs-mcp'], env: { TOKEN: '${DOCS_TOKEN}' } }
  const LEGACY_SSE = { name: 'legacy', transport: 'sse', url: 'https://example.com/sse' }
  const servers = (...list: object[]) => ({
    'mcp/mcp.json': JSON.stringify({ servers: list }),
  })

  it('workspace：写进 .agents/mcp_config.json，列进 exclude，uninstall 时删掉', async () => {
    install(home.current, ['antigravity'])
    const { cwd } = await pulled()
    expect(JSON.parse(read(cwd, FILE))).toEqual({ mcpServers: { docs: DOCS } })
    expect(read(cwd, '.git/info/exclude')).toContain(`\n/${FILE}\n`)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    expect(await exitCodeOf(cwd, 'uninstall')).toBe(0)
    expect(hasFile(cwd, FILE)).toBe(false)
    expect(read(cwd, '.git/info/exclude')).not.toContain('ruleo:ai')
  })

  it('workspace：文件里已有你自己的条目，pull 和 uninstall 都不动它们', async () => {
    install(home.current, ['antigravity'])
    const mine = [
      '{',
      '  // 自己的',
      '  "mcpServers": {',
      '    "mine": {',
      '      "serverUrl": "https://example.com/mine",',
      '      "disabled": true // 先关着',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n')
    const { cwd } = await pulled({ files: { [FILE]: mine } })
    const text = read(cwd, FILE)
    // 从开头到自己的条目结束，一个字节都没变
    const [own = ''] = mine.split('\n  }\n', 1)
    expect(text.startsWith(own)).toBe(true)
    expect(text).toContain('"docs": {')
    // 项目提交了的文件，改了照样看得到
    expect(read(cwd, '.git/info/exclude')).not.toContain(FILE)
    expect(await exitCodeOf(cwd, 'uninstall')).toBe(0)
    expect(read(cwd, FILE)).toBe(mine)
  })

  it('不支持 SSE：不写给它，警告是哪个服务、怎么改；别的工具照写', async () => {
    install(home.current, ['claude', 'antigravity'])
    const team = teamRepository(servers({ name: 'docs', command: 'npx' }, LEGACY_SSE))
    const { cwd, pull } = await pulled({ team })
    expect(JSON.parse(read(cwd, FILE))).toEqual({ mcpServers: { docs: { command: 'npx' } } })
    expect(read(cwd, '.mcp.json')).toContain('"legacy"')
    expect(pull.stderr).toContain('Antigravity 不支持 sse')
    expect(pull.stderr).toContain('legacy')
    expect(pull.stderr).toContain('换成 stdio、http')
    expect(pull.stderr).not.toContain('docs')
    // 用 tools 不发给它：不再警告
    changeTeam(team, servers({ ...LEGACY_SSE, tools: ['claude'] }))
    const again = await ai(cwd, 'pull')
    expect(again.stderr).not.toContain('sse')
  })

  it('升级前接入过的项目：再 pull 补上这个文件，别的不动', async () => {
    install(home.current, ['antigravity'])
    const { cwd } = await pulled()
    // 升级前的 ruleo 不写它，账本里也没有
    rmSync(path.join(cwd, FILE))
    editLedger(`${projectData(home.current)}/state.json`, (state) => {
      delete state.mcp[path.join(cwd, FILE)]
      state.created = state.created.filter((file) => file !== path.join(cwd, FILE))
    })
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(item?.issues).toEqual([])
    const changes = item?.data?.scopes[0]?.changes.filter(({ action }) => action !== 'current')
    expect(changes).toEqual([
      { action: 'add', kind: 'mcp', path: FILE, name: 'docs', tools: ['antigravity'] },
    ])
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  describe('user：升级前写的条目（没有超时，SSE 写成了 url）', () => {
    const USER_FILE = '.gemini/config/mcp_config.json'
    const OLD = { docs: { command: 'npx' }, legacy: { url: LEGACY_SSE.url } }

    async function upgraded(onDisk: object) {
      install(home.current, ['antigravity'])
      const team = teamRepository(
        servers({ name: 'docs', command: 'npx', timeout: 600_000 }, LEGACY_SSE),
      )
      const cwd = workspaceProject()
      await ai(cwd, 'init', team, '--scope', 'user')
      await ai(cwd, 'pull')
      write(home.current, USER_FILE, JSON.stringify({ mcpServers: onDisk }))
      editLedger('.ruleo/ai/user/state.json', (state) => {
        state.mcp[path.join(home.current, USER_FILE)] = Object.fromEntries(
          Object.entries(OLD).map(([name, entry]) => [name, hashOf(JSON.stringify(entry))]),
        )
      })
      return aiJson(cwd, 'pull')
    }

    it('没改过：更新成新写法，去掉 SSE 的，不当成你改过的', async () => {
      const { exitCode, item } = await upgraded(OLD)
      expect(exitCode).toBe(0)
      expect(item?.issues).toEqual([])
      expect(JSON.parse(read(home.current, USER_FILE))).toEqual({
        mcpServers: { docs: { command: 'npx', timeoutSeconds: 600 } },
      })
    })

    it('改过：照样保留', async () => {
      const changed = { ...OLD, docs: { command: 'pnpm' } }
      const { item } = await upgraded(changed)
      expect(item?.issues?.map(({ message }) => message)).toEqual([
        expect.stringMatching(/^要用团队的版本就删掉/u),
      ])
      expect(JSON.parse(read(home.current, USER_FILE))).toEqual({
        mcpServers: { docs: { command: 'pnpm' } },
      })
    })
  })
})

describe('status', () => {
  it('不拉取，只比较；没有差别时退出码 0', async () => {
    install(home.current, ['claude'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository())
    const pending = await ai(cwd)
    expect(pending.exitCode).toBe(1)
    expect(pending.stdout).toContain('要新增 .claude/rules/commit.md')
    expect(pending.stdout).toContain('运行 pnpm ruleo ai pull 同步。')
    expect(hasFile(cwd, '.claude')).toBe(false)
    await ai(cwd, 'pull')
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('--json 的形状', async () => {
    install(home.current, ['claude'])
    const { cwd, team } = await pulled()
    const { item } = await aiJson(cwd, 'status')
    const scope = item?.data?.scopes[0]
    expect(item?.data).toMatchObject({ action: 'status', dryRun: true })
    expect(scope).toMatchObject({
      scope: 'workspace',
      base: cwd,
      repo: team,
      tools: ['claude'],
      missingTools: [],
    })
    expect(scope?.rev).toMatch(/^[\da-f]{7,}$/u)
    expect(scope?.changes).toContainEqual({
      action: 'current',
      kind: 'mcp',
      path: '.mcp.json',
      name: 'docs',
      tools: ['claude'],
    })
    expect(scope?.changes).toContainEqual({
      action: 'current',
      kind: 'file',
      path: '.claude/skills/deploy/SKILL.md',
      tools: ['claude'],
    })
  })
})

describe('uninstall', () => {
  it('撤回 ruleo 写的全部内容，留下你改过的和项目自己的', async () => {
    install(home.current)
    const { cwd } = await pulled({ files: { 'AGENTS.md': '# 说明\n' } })
    write(cwd, '.cursor/rules/commit.mdc', '改过\n')
    const preview = await ai(cwd, 'uninstall', '--dry-run')
    expect(preview.stdout).toContain('要删除 .claude/rules/commit.md')
    expect(preview.stdout).toMatch(/^ {2}要撤回 \d+ 处$/mu)
    expect(preview.stdout).not.toContain('还差')
    // 只去掉 ruleo 那一段，文件还在
    expect(preview.stdout).toContain('要删除 AGENTS.md 里的团队规则\n')
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)

    const { exitCode, item } = await aiJson(cwd, 'uninstall')
    expect(exitCode).toBe(0)
    expect(read(cwd, 'AGENTS.md')).toBe('# 说明\n')
    expect(read(cwd, '.cursor/rules/commit.mdc')).toBe('改过\n')
    expect(item?.issues?.[0]?.message).toMatch(
      /^不用了就自己删掉（或加 --force）：你改过这个文件，ruleo 没有删它/u,
    )
    for (const file of [
      '.claude/rules/commit.md',
      '.claude/skills/deploy',
      '.mcp.json',
      '.cursor/mcp.json',
      '.github/mcp.json',
      '.codex/config.toml',
      '.agents/skills/deploy',
      '.github/instructions/commit.instructions.md',
    ]) {
      expect(hasFile(cwd, file), file).toBe(false)
    }
    expect(read(cwd, '.git/info/exclude')).not.toContain('ruleo:ai')
    expect(readdirSync(path.join(home.current, '.ruleo/ai/projects'))).toEqual([])
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })

  it('有文件读不出来、标记坏了：账本留着，修好以后再 uninstall 能撤干净', async () => {
    install(home.current, ['cursor', 'codex'])
    const { cwd } = await pulled({ files: { 'AGENTS.md': '# 说明\n' } })
    const mcp = read(cwd, '.cursor/mcp.json')
    const agents = read(cwd, 'AGENTS.md')
    write(cwd, '.cursor/mcp.json', mcp.replace(/\}\s*$/u, ''))
    write(cwd, 'AGENTS.md', agents.replace('<!-- ruleo:ai:rules:end -->', ''))

    const broken = await aiJson(cwd, 'uninstall')
    expect(broken.exitCode).toBe(1)
    expect(broken.item?.issues?.map((issue) => issue.file)).toEqual([
      '.cursor/mcp.json',
      'AGENTS.md',
    ])
    // 别的照常撤回
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(false)

    write(cwd, '.cursor/mcp.json', mcp)
    write(cwd, 'AGENTS.md', agents)
    expect(await exitCodeOf(cwd, 'uninstall')).toBe(0)
    expect(hasFile(cwd, '.cursor/mcp.json')).toBe(false)
    expect(read(cwd, 'AGENTS.md')).toBe('# 说明\n')
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })

  it('标记本来就坏、ruleo 没写过的 AGENTS.md：不挡着 uninstall', async () => {
    install(home.current, ['codex'])
    const broken = '# 说明\n\n<!-- ruleo:ai:rules:start -->\n半截\n'
    const cwd = workspaceProject({ 'AGENTS.md': broken })
    await ai(cwd, 'init', teamRepository())
    expect(await exitCodeOf(cwd, 'pull')).toBe(1)
    expect(await exitCodeOf(cwd, 'uninstall')).toBe(0)
    expect(read(cwd, 'AGENTS.md')).toBe(broken)
  })

  it('ruleo 新建的 AGENTS.md 里你加了内容：留下来归你，不再排除', async () => {
    install(home.current, ['codex'])
    const { cwd } = await pulled()
    write(cwd, 'AGENTS.md', `# 我写的\n\n${read(cwd, 'AGENTS.md')}`)
    await ai(cwd, 'uninstall')
    expect(read(cwd, 'AGENTS.md')).toBe('# 我写的\n')
    expect(git(cwd, 'status', '--porcelain')).toBe('?? AGENTS.md\n')
  })
})

describe('--scope user', () => {
  it('写进家目录，所有项目都生效', async () => {
    install(home.current, ['claude', 'codex'])
    const cwd = workspaceProject()
    const team = teamRepository()
    expect(await exitCodeOf(cwd, 'init', team, '--scope', 'user')).toBe(0)
    const { exitCode, item } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(read(home.current, '.claude/rules/commit.md')).toBe(COMMIT_RULE)
    expect(read(home.current, '.agents/skills/deploy/SKILL.md')).toBe(DEPLOY_SKILL)
    expect(read(home.current, '.codex/AGENTS.md')).toContain('提交信息用 Conventional Commits。')
    expect(read(home.current, '.codex/config.toml')).toBe(CODEX_TOML)
    const claudeJson = JSON.parse(read(home.current, '.claude.json')) as { mcpServers: object }
    expect(Object.keys(claudeJson.mcpServers)).toEqual(['docs', 'search'])
    expect(hasFile(cwd, '.claude')).toBe(false)
    expect(item?.data?.scopes[0]?.changes).toContainEqual(
      expect.objectContaining({ action: 'add', path: '~/.claude/rules/commit.md' }),
    )

    // 删光以后工具自己的目录还在：不然就算「没装」了
    await ai(cwd, 'uninstall')
    expect(hasFile(home.current, '.claude')).toBe(true)
    expect(hasFile(home.current, '.codex')).toBe(true)
    expect(hasFile(home.current, '.claude/rules/commit.md')).toBe(false)
    expect(hasFile(home.current, '.codex/AGENTS.md')).toBe(false)
    expect(hasFile(home.current, '.claude.json')).toBe(false)
  })

  it('两个范围都接入了：不写 --scope 时一起处理', async () => {
    install(home.current, ['claude'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository(), '--scope', 'user')
    await ai(cwd, 'init', teamRepository())
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.data?.scopes.map((scope) => scope.scope)).toEqual(['workspace', 'user'])
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
    expect(hasFile(home.current, '.claude/rules/commit.md')).toBe(true)
    const only = await aiJson(cwd, 'status', '--scope', 'user')
    expect(only.item?.data?.scopes.map((scope) => scope.scope)).toEqual(['user'])
  })
})
