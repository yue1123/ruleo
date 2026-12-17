/** 只卸载某几个工具、在终端里勾选、装回来。全部卸载的用例在 ai.test.ts */

import path from 'node:path'
import { rmSync, readdirSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import type { Scope, ToolId } from '../../src/plugins/ai/tools.ts'

import { git } from '../helpers.ts'
import { KEYS } from '../terminal.ts'
import { ownersOf } from '../../src/plugins/ai/ledger.ts'
import { TOOLS, TOOL_IDS } from '../../src/plugins/ai/tools.ts'
import {
  ai,
  read,
  write,
  aiJson,
  connect,
  hasFile,
  install,
  useHome,
  snapshot,
  changeTeam,
  exitCodeOf,
  errorCodeOf,
  aiInTerminal,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

const { down: DOWN, space: SPACE, enter: ENTER, ctrlD: CTRL_D, escape: ESCAPE } = KEYS

/** 在假终端里等这句出现再按键 */
const PICKER = 'esc 取消'

/** 快照里属于这个工具、没有别的工具在用的文件 */
function ownedOnlyBy(tool: ToolId, scope: Scope, base: string, files: string[]): string[] {
  const location = { scope, base, directory: '' }
  return files.filter((file) => {
    const owners = ownersOf(location, path.join(base, file))
    return owners.length === 1 && owners[0] === tool
  })
}

describe.each(['workspace', 'user'] as const)('uninstall --tool（%s）', (scope) => {
  it.each(TOOL_IDS)('%s：只撤它的，其他工具一个字节都不动，再 pull 不装回来', async (tool) => {
    install(home.current)
    const { cwd, team } = await connect({ scope })
    const base = scope === 'user' ? home.current : cwd
    const before = snapshot(base)
    const owned = ownedOnlyBy(tool, scope, base, Object.keys(before))
    expect(owned.length).toBeGreaterThan(0)

    const { exitCode, item } = await aiJson(cwd, 'uninstall', '--tool', tool)
    expect(exitCode).toBe(0)
    expect(item?.data?.scopes[0]?.excludedTools).toEqual([tool])
    const expected = Object.fromEntries(
      Object.entries(before).filter(([file]) => !owned.includes(file)),
    )
    expect(snapshot(base)).toEqual(expected)

    // 不算「还差」，团队更新以后 pull 也不写它的
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    changeTeam(team, { 'rules/new.md': '新规则\n' })
    await ai(cwd, 'pull')
    const after = Object.keys(snapshot(base))
    expect(ownedOnlyBy(tool, scope, base, after)).toEqual([])
  })
})

describe('uninstall --tool', () => {
  it('共用的 .agents/skills：另一个还在用时留下，两个都卸载后才删', async () => {
    install(home.current, ['claude', 'codex', 'antigravity'])
    const { cwd } = await connect()
    const first = await ai(cwd, 'uninstall', '--tool', 'codex')
    expect(first.stderr).toContain('Antigravity 还在用')
    expect(hasFile(cwd, '.agents/skills/deploy/SKILL.md')).toBe(true)
    expect(read(cwd, '.git/info/exclude')).toContain('/.agents/skills/deploy/SKILL.md')
    expect(read(cwd, '.git/info/exclude')).not.toContain('/.codex/config.toml')
    await ai(cwd, 'uninstall', '--tool', 'antigravity')
    expect(hasFile(cwd, '.agents/skills/deploy')).toBe(false)
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it('可以写多次；--dry-run 只列出来，什么都不改', async () => {
    install(home.current)
    const { cwd } = await connect()
    const before = snapshot(cwd)
    const tools = ['--tool', 'codex', '--tool', 'cursor']
    const preview = await ai(cwd, 'uninstall', ...tools, '--dry-run')
    expect(preview.stdout).toContain('要删除 .cursor/mcp.json docs')
    expect(preview.stdout).not.toContain('.claude')
    expect(snapshot(cwd)).toEqual(before)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)

    const { item } = await aiJson(cwd, 'uninstall', ...tools)
    expect(item?.data?.only).toEqual(['codex', 'cursor'])
    expect(item?.data?.scopes[0]?.tools).toEqual(['claude', 'copilot', 'antigravity'])
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(false)
    expect(hasFile(cwd, 'AGENTS.md')).toBe(false)
  })

  it('你改过的文件保留，--force 才删', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    write(cwd, '.cursor/rules/commit.mdc', '改过\n')
    const { item } = await aiJson(cwd, 'uninstall', '--tool', 'cursor')
    expect(read(cwd, '.cursor/rules/commit.mdc')).toBe('改过\n')
    expect(item?.issues?.map((issue) => issue.file)).toEqual(['.cursor/rules/commit.mdc'])
    expect(hasFile(cwd, '.cursor/rules/style.mdc')).toBe(false)

    const other = await connect()
    write(other.cwd, '.cursor/rules/commit.mdc', '改过\n')
    await ai(other.cwd, 'uninstall', '--tool', 'cursor', '--force')
    expect(hasFile(other.cwd, '.cursor/rules/commit.mdc')).toBe(false)
  })

  it('项目自己的 MCP 条目、AGENTS.md 的原文都不动', async () => {
    install(home.current, ['claude', 'codex'])
    const toml = 'model = "o5"\n\n[mcp_servers.mine]\ncommand = "mine"\n'
    const { cwd } = await connect({
      files: { 'AGENTS.md': '# 说明\n', '.codex/config.toml': toml },
    })
    await ai(cwd, 'uninstall', '--tool', 'codex')
    expect(read(cwd, 'AGENTS.md')).toBe('# 说明\n')
    expect(read(cwd, '.codex/config.toml')).toBe(toml)
  })

  it('init 时写了 --tool 的：同样只撤一个', async () => {
    install(home.current)
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository(), '--tool', 'claude', '--tool', 'cursor')
    await ai(cwd, 'pull')
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(false)
    const { item, stderr } = await aiJson(cwd, 'pull')
    expect(stderr).toBe('')
    expect(item?.data?.scopes[0]).toMatchObject({ tools: ['claude'], excludedTools: ['cursor'] })
  })

  it('工具已经从机器上删掉：ruleo 以前写的照样撤回', async () => {
    install(home.current, ['claude', 'codex'])
    const { cwd } = await connect()
    rmSync(path.join(home.current, TOOLS.codex.home), { recursive: true })
    expect(await exitCodeOf(cwd, 'uninstall', '--tool', 'codex')).toBe(0)
    expect(hasFile(cwd, 'AGENTS.md')).toBe(false)
    expect(hasFile(cwd, '.codex/config.toml')).toBe(false)
    expect(hasFile(cwd, '.agents/skills/deploy')).toBe(false)
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
  })

  it('共用目录的两个工具都从机器上删掉了：卸载一个就撤掉', async () => {
    install(home.current, ['claude', 'codex', 'antigravity'])
    const team = teamRepository({
      'skills/deploy/SKILL.md': '---\nname: deploy\ndescription: 部署\n---\n',
    })
    const { cwd } = await connect({ team })
    for (const tool of ['codex', 'antigravity'] as const) {
      rmSync(path.join(home.current, TOOLS[tool].home), { recursive: true })
    }
    expect(await exitCodeOf(cwd, 'uninstall', '--tool', 'codex')).toBe(0)
    expect(hasFile(cwd, '.agents/skills/deploy')).toBe(false)
  })

  it('撤掉的是最后一个在用的：等同全部卸载，数据一起清掉', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    await ai(cwd, 'uninstall', '--tool', 'claude')
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    expect(readdirSync(path.join(home.current, '.ruleo/ai/projects'))).toEqual([])
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
  })

  it('没接入过、已经卸载过的：报错，不悄悄成功', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    const never = await aiJson(cwd, 'uninstall', '--tool', 'codex')
    expect(never.exitCode).toBe(2)
    expect(never.error?.code).toBe('AI_TOOL_NOT_CONNECTED')
    expect(never.error?.message).toContain('claude、cursor')
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    const again = await aiJson(cwd, 'uninstall', '--tool', 'cursor')
    expect(again.error?.code).toBe('AI_TOOL_NOT_CONNECTED')
    expect(again.error?.message).toContain('pnpm ruleo ai install --tool cursor')
  })

  it('两个范围都接入了：--scope 只动那一个', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd, team } = await connect()
    await ai(cwd, 'init', team, '--scope', 'user')
    await ai(cwd, 'pull')
    await ai(cwd, 'uninstall', '--tool', 'cursor', '--scope', 'user')
    expect(hasFile(home.current, '.cursor/rules/commit.mdc')).toBe(false)
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(true)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('有文件读不出来：账本留着，修好以后再卸载一次能撤干净', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    const mcp = read(cwd, '.cursor/mcp.json')
    write(cwd, '.cursor/mcp.json', '{')
    expect(await exitCodeOf(cwd, 'uninstall', '--tool', 'cursor')).toBe(1)
    write(cwd, '.cursor/mcp.json', mcp)
    expect(await exitCodeOf(cwd, 'uninstall', '--tool', 'cursor')).toBe(0)
    expect(hasFile(cwd, '.cursor/mcp.json')).toBe(false)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })
})

describe('在终端里勾选', () => {
  it('去掉勾的留下，其余卸载', async () => {
    install(home.current, ['claude', 'cursor', 'codex'])
    const { cwd } = await connect()
    const { exitCode, screen } = await aiInTerminal(
      cwd,
      { until: PICKER, keys: [SPACE, ENTER] },
      'uninstall',
    )
    expect(exitCode).toBe(0)
    expect(screen).toMatch(/◼ Claude Code\s+--tool claude/u)
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(true)
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(false)
    expect(hasFile(cwd, 'AGENTS.md')).toBe(false)
    const { item } = await aiJson(cwd, 'status')
    expect(item?.data?.scopes[0]?.excludedTools).toEqual(['cursor', 'codex'])
  })

  it('默认全选，直接回车就是全部卸载', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    await aiInTerminal(cwd, { until: PICKER, keys: [ENTER] }, 'uninstall')
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
    expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(false)
  })

  it('一个都不选时不让提交；Esc 取消，什么都不改，退出码 130', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    const before = snapshot(cwd)
    const { exitCode, screen } = await aiInTerminal(
      cwd,
      { until: PICKER, keys: [SPACE, DOWN, SPACE, ENTER, ESCAPE] },
      'uninstall',
    )
    expect(screen).toContain('至少选一个')
    expect(exitCode).toBe(130)
    expect(snapshot(cwd)).toEqual(before)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('按 Ctrl+D 等同取消，不会一直等下去', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    const before = snapshot(cwd)
    const { exitCode } = await aiInTerminal(cwd, { until: PICKER, keys: [CTRL_D] }, 'uninstall')
    expect(exitCode).toBe(130)
    expect(snapshot(cwd)).toEqual(before)
  })

  it.each([[['--yes']], [['--tool', 'claude', '--tool', 'cursor']]])(
    '写了 %s：不提问',
    async (parameters) => {
      install(home.current, ['claude', 'cursor'])
      const { cwd } = await connect()
      const { screen } = await aiInTerminal(
        cwd,
        { until: PICKER, keys: [] },
        'uninstall',
        ...parameters,
      )
      expect(screen).toBe('')
      expect(hasFile(cwd, '.claude/rules/commit.md')).toBe(false)
    },
  )
})

describe('install --tool', () => {
  it('把卸载过的加回来，马上写好；别的工具不动', async () => {
    install(home.current)
    const { cwd } = await connect()
    const before = snapshot(cwd)
    await ai(cwd, 'uninstall', '--tool', 'codex')
    const { exitCode, item } = await aiJson(cwd, 'install', '--tool', 'codex')
    expect(exitCode).toBe(0)
    expect(item?.data?.scopes[0]?.excludedTools).toEqual([])
    expect(item?.data?.scopes[0]?.changes.every(({ tools }) => tools.includes('codex'))).toBe(true)
    expect(snapshot(cwd)).toEqual(before)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it('init 时没选的也能加；--dry-run 不改任何东西', async () => {
    install(home.current, ['claude', 'cursor'])
    const cwd = workspaceProject()
    await ai(cwd, 'init', teamRepository(), '--tool', 'claude')
    await ai(cwd, 'pull')
    const preview = await ai(cwd, 'install', '--tool', 'cursor', '--dry-run')
    expect(preview.stdout).toContain('要新增 .cursor/rules/commit.mdc')
    expect(hasFile(cwd, '.cursor')).toBe(false)
    await ai(cwd, 'install', '--tool', 'cursor')
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(true)
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.data?.scopes[0]?.tools).toEqual(['claude', 'cursor'])
  })

  it('工具没装：记下来并提示，不建目录', async () => {
    install(home.current, ['claude', 'cursor'])
    const { cwd } = await connect()
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    rmSync(path.join(home.current, '.cursor'), { recursive: true })
    const { stderr } = await ai(cwd, 'install', '--tool', 'cursor')
    expect(stderr).toContain('Cursor 没装')
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(false)
    install(home.current, ['cursor'])
    await ai(cwd, 'pull')
    expect(hasFile(cwd, '.cursor/rules/commit.mdc')).toBe(true)
  })

  it('不写 --tool：报缺参数', async () => {
    const cwd = workspaceProject()
    expect(await errorCodeOf(cwd, 'install')).toBe('MISSING_OPTION')
  })
})
