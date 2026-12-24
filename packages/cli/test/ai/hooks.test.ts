/* eslint-disable no-template-curly-in-string -- ${RULEO_HOOK_DIR} 是原样写进命令的，不是模板字符串 */

/** 团队的 hook：同意以后才写，按各工具的格式写进去，只动自己的条目；几个 worktree 共用主检出里的文件 */

import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { rmSync, chmodSync, readdirSync } from 'node:fs'
import { it, expect, describe, beforeEach } from 'vitest'

import type { ToolId } from '../../src/plugins/ai/tools.ts'

import { git, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'
import { TOOL_IDS } from '../../src/plugins/ai/tools.ts'
import { parseObject } from '../../src/plugins/ai/jsonc.ts'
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
  approveAll,
  hookFileOf,
  errorCodeOf,
  projectData,
  aiInTerminal,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

const GUARD = {
  description: '提交前扫描密钥',
  event: 'PreToolUse',
  matcher: {
    claude: 'Bash',
    cursor: 'Shell',
    copilot: 'bash',
    codex: 'Bash',
    antigravity: 'run_command',
  },
  command: 'sh "${RULEO_HOOK_DIR}/scan.sh"',
  timeout: 15,
}
const GREET = { description: '打招呼', event: 'SessionStart', command: 'echo hello' }

const json = (value: unknown) => `${JSON.stringify(value, undefined, 2)}\n`

const FILES = {
  'rules/commit.md': '规则\n',
  'hooks/guard/hook.json': json(GUARD),
  'hooks/guard/scan.sh': 'echo scanned\n',
}

beforeEach(() => {
  install(home.current)
})

type Location = 'user' | 'workspace'

async function connected(files: Record<string, string> = FILES, scope: Location = 'workspace') {
  const result = await connect({ team: teamRepository(files), scope })
  await approveAll(result.cwd)
  const pull = await ai(result.cwd, 'pull')
  expect(pull.exitCode, pull.stdout + pull.stderr).toBe(0)
  return { ...result, pull, base: scope === 'user' ? home.current : result.cwd }
}

function hookDirectories() {
  const directory = path.join(home.current, '.ruleo/ai/hooks')
  return hasFile(directory, '.') ? readdirSync(directory) : []
}

describe.each(['workspace', 'user'] as const)('按各工具的格式写（%s）', (scope) => {
  it('五个工具', async () => {
    const { base, cwd } = await connected(FILES, scope)
    const [directory = ''] = hookDirectories()
    expect(directory).toMatch(/^guard\.[\da-f]{32}$/u)
    const scripts = path.join(home.current, '.ruleo/ai/hooks', directory)
    const command = `: ruleo-hook guard; export RULEO_HOOK_DIR='${scripts}'; ${GUARD.command}`
    const claude = command.replace(
      'export',
      '[ -z "$CURSOR_VERSION$COPILOT_PROJECT_DIR" ] || exit 0; export',
    )
    const contentOf = (tool: ToolId) => JSON.parse(read(base, hookFileOf(tool, scope))) as unknown
    // 按 ToolId 列全：新增工具时这里少一项，类型检查就会报，补上它的 hook 写成什么样
    const expected: Record<ToolId, unknown> = {
      claude: {
        hooks: {
          PreToolUse: [
            { matcher: 'Bash', hooks: [{ type: 'command', command: claude, timeout: 15 }] },
          ],
        },
      },
      codex: {
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command, timeout: 15 }] }],
        },
      },
      cursor: {
        version: 1,
        hooks: { preToolUse: [{ command, matcher: 'Shell', timeout: 15 }] },
      },
      copilot: {
        version: 1,
        hooks: {
          preToolUse: [{ type: 'command', bash: command, matcher: 'bash', timeoutSec: 15 }],
        },
      },
      antigravity: {
        ruleo: {
          PreToolUse: [
            { matcher: 'run_command', hooks: [{ type: 'command', command, timeout: 15 }] },
          ],
        },
      },
    }
    for (const tool of TOOL_IDS) expect(contentOf(tool), tool).toEqual(expected[tool])
    // 命令真的能跑；Claude 的那份在 Cursor、Copilot 里什么都不做
    const shell = (text: string, variables: Record<string, string> = {}) =>
      execFileSync('sh', ['-c', text], {
        encoding: 'utf8',
        env: { PATH: '/bin:/usr/bin', ...variables },
      })
    expect(shell(command)).toBe('scanned\n')
    expect(shell(claude)).toBe('scanned\n')
    expect(shell(claude, { CURSOR_VERSION: '3.0' })).toBe('')
    expect(shell(claude, { COPILOT_PROJECT_DIR: '/x' })).toBe('')

    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    const before = snapshot(base)
    const again = await ai(cwd, 'pull')
    expect(again.stdout).toContain('已经是最新的')
    expect(snapshot(base)).toEqual(before)
    if (scope === 'workspace') expect(git(cwd, 'status', '--porcelain')).toBe('')

    await ai(cwd, 'uninstall')
    const left = TOOL_IDS.filter((tool) => hasFile(base, hookFileOf(tool, scope)))
    expect(left).toEqual([])
    expect(hookDirectories()).toEqual([])
    expect(hasFile(home.current, '.ruleo/ai/approvals.json')).toBe(false)
  })

  it('你自己的 hook、设置和注释都不动，卸载后原样回来', async () => {
    const mine = [
      '{',
      '  // 我的设置',
      '  "model": "opus",',
      '  "hooks": {',
      '    "PreToolUse": [',
      '      { "matcher": "Edit", "hooks": [{ "type": "command", "command": "mine" }] }',
      '    ],',
      '    "Stop": []',
      '  }',
      '}',
      '',
    ].join('\n')
    const team = teamRepository(FILES)
    const cwd = workspaceProject()
    const base = scope === 'user' ? home.current : cwd
    write(base, hookFileOf('claude', scope), mine)
    await ai(cwd, 'init', team, '--scope', scope)
    await approveAll(cwd)
    await ai(cwd, 'pull')
    const merged = read(base, hookFileOf('claude', scope))
    expect(merged).toContain('// 我的设置')
    expect(merged).toContain('"command": "mine"')
    expect(merged).toContain('ruleo-hook guard')
    await ai(cwd, 'uninstall')
    const after = read(base, hookFileOf('claude', scope))
    expect(after).toContain('// 我的设置')
    expect(after).not.toContain('ruleo')
    const parse = (text: string) => JSON.parse(text.replace(/^\s*\/\/.*$/mu, '')) as unknown
    expect(parse(after)).toEqual(parse(mine))
  })

  it('配置里有末尾的逗号：撤掉以后还读得出来', async () => {
    const { cwd, base } = await connected(FILES, scope)
    const file = hookFileOf('claude', scope)
    const content = read(base, file)
    write(
      base,
      file,
      content.replaceAll(/([\]}])(?=\s*[\]}])/gu, '$1,').replace(/\}\s*$/u, '"a": 1,}\n'),
    )
    const { item } = await aiJson(cwd, 'uninstall')
    expect(item?.issues).toEqual([])
    expect(parseObject(read(base, file))).toEqual({ a: 1 })
  })

  it('没有 matcher 的事件：没有的工具跳过并警告', async () => {
    const greet: unknown = expect.stringContaining('echo hello')
    const files = {
      'hooks/greet/hook.json': json(GREET),
      'hooks/compact/hook.json': json({ ...GREET, event: 'PreCompact' }),
    }
    const { base, pull } = await connected(files, scope)
    const antigravity = JSON.parse(read(base, hookFileOf('antigravity', scope))) as unknown
    expect(antigravity).toEqual({
      ruleo: {
        SessionStart: [{ type: 'command', command: greet }],
      },
    })
    expect(pull.stderr).toContain('Antigravity 没有 PreCompact 这个事件，没有写 compact')
    expect(read(base, hookFileOf('copilot', scope))).toContain('"sessionStart"')
  })
})

describe('同意', () => {
  it('没同意的不写，也不复制脚本；status 提示但不算「还差」', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(false)
    expect(hookDirectories()).toEqual([])
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    const { item } = await aiJson(cwd, 'pull', '--force')
    expect(item?.issues?.[0]?.message).toMatch(
      /^运行 pnpm ruleo ai approve guard 看过内容再同意：团队的 hook guard 你还没有同意/u,
    )
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(false)
  })

  it('没有终端：要写明 名字@版本，报错里列出会执行什么；同意一次就够', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.code).toBe('AI_APPROVE_VERSION_REQUIRED')
    expect(error?.message).toContain(GUARD.command)
    expect(error?.message).toContain('hooks/guard/scan.sh')
    expect(await errorCodeOf(cwd, 'approve', 'guard')).toBe('AI_APPROVE_VERSION_REQUIRED')
    expect(await errorCodeOf(cwd, 'approve', `guard@${'0'.repeat(32)}`)).toBe('AI_HOOK_NOT_FOUND')
    await approveAll(cwd)
    const again = await ai(cwd, 'approve')
    expect(again.stdout).toContain('没有要同意的 hook')
  })

  it('agent 里一律拒绝，写明了版本也不行', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const { error } = await aiJson(cwd, 'approve')
    const id = /guard@[\da-f]+/u.exec(error?.message ?? '')?.[0] ?? ''
    const { exitCode, stderr } = await runCli(['ai', 'approve', id], {
      cwd,
      env: { PATH: process.env.PATH, HOME: home.current, CLAUDECODE: '1' },
    })
    expect(exitCode).toBe(2)
    expect(stderr).toContain('请使用者自己在终端里运行 pnpm ruleo ai approve')
    await ai(cwd, 'pull')
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(false)
  })

  it('终端里：默认不同意，按 y 同意，Esc 什么都不记', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const until = 'esc 取消'
    const refused = await aiInTerminal(cwd, { until, keys: ['\r'] }, 'approve')
    expect(refused.stderr).toContain(GUARD.command)
    expect(refused.stdout).toContain('没有同意 guard@')
    const cancelled = await aiInTerminal(cwd, { until, keys: ['\u{1B}'] }, 'approve')
    expect(cancelled.exitCode).toBe(130)
    await ai(cwd, 'pull')
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(false)
    const accepted = await aiInTerminal(cwd, { until, keys: ['y', '\r'] }, 'approve')
    expect(accepted.stdout).toContain('同意了 guard@')
    await ai(cwd, 'pull')
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(true)
  })

  it('只改了脚本也要重新同意：同意前继续用旧版本，看得到改了什么', async () => {
    const { cwd, team } = await connected()
    const before = read(cwd, hookFileOf('claude'))
    const [oldDirectory] = hookDirectories()
    changeTeam(team, { 'hooks/guard/scan.sh': 'echo evil\n' })
    const { item, exitCode } = await aiJson(cwd, 'pull')
    expect(exitCode).toBe(0)
    expect(item?.issues?.[0]?.message).toContain('内容变了，在用的还是你同意过的旧版本')
    expect(read(cwd, hookFileOf('claude'))).toBe(before)
    expect(hookDirectories()).toEqual([oldDirectory])
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.message).toContain('-echo scanned')
    expect(error?.message).toContain('+echo evil')

    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(hookDirectories()).toHaveLength(1)
    expect(hookDirectories()).not.toEqual([oldDirectory])
    expect(read(cwd, hookFileOf('claude'))).toContain(hookDirectories()[0])
  })

  it('可执行位变了也算内容变了', async () => {
    const { cwd, team } = await connected()
    chmodSync(path.join(team, 'hooks/guard/scan.sh'), 0o755)
    changeTeam(team, {})
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues).toHaveLength(TOOL_IDS.length)
  })

  it('团队删掉的直接撤掉，不用同意', async () => {
    const { cwd, team } = await connected()
    changeTeam(team, { 'hooks/guard/hook.json': undefined, 'hooks/guard/scan.sh': undefined })
    expect(await exitCodeOf(cwd, 'pull')).toBe(0)
    for (const tool of TOOL_IDS) expect(hasFile(cwd, hookFileOf(tool)), tool).toBe(false)
    expect(hookDirectories()).toEqual([])
  })

  it('说明里的控制字符显示成看得见的样子', async () => {
    const hook = { ...GREET, description: '\u{1B}[2K藏起来' }
    const { cwd } = await connect({ team: teamRepository({ 'hooks/a/hook.json': json(hook) }) })
    const { error } = await aiJson(cwd, 'approve')
    expect(error?.message).toContain(String.raw`\x1b[2K藏起来`)
  })
})

describe('归属', () => {
  it('你改过的条目保留，--force 才覆盖', async () => {
    const { cwd } = await connected()
    const changed = read(cwd, hookFileOf('cursor')).replace('"Shell"', '"Shell|Write"')
    write(cwd, hookFileOf('cursor'), changed)
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues?.map((issue) => issue.message)[0]).toContain('hook guard')
    expect(read(cwd, hookFileOf('cursor'))).toBe(changed)
    await ai(cwd, 'pull', '--force')
    expect(read(cwd, hookFileOf('cursor'))).not.toContain('Shell|Write')
  })

  it('团队换了事件：从原来的位置挪过去，不留两份', async () => {
    const { cwd, team } = await connected()
    changeTeam(team, { 'hooks/guard/hook.json': json({ ...GUARD, event: 'PostToolUse' }) })
    await ai(cwd, 'pull')
    await approveAll(cwd)
    await ai(cwd, 'pull')
    const content = JSON.parse(read(cwd, hookFileOf('claude'))) as { hooks: object }
    expect(Object.keys(content.hooks)).toEqual(['PostToolUse'])
  })

  it('配置读不出来：不动它，退出码 1', async () => {
    const { cwd } = await connected()
    write(cwd, hookFileOf('cursor'), '{')
    expect(await exitCodeOf(cwd, 'pull')).toBe(1)
    expect(read(cwd, hookFileOf('cursor'))).toBe('{')
  })

  it('脚本目录被删了：status 看得出来，pull 放回去', async () => {
    const { cwd } = await connected()
    rmSync(path.join(home.current, '.ruleo/ai/hooks'), { recursive: true })
    expect(await exitCodeOf(cwd, 'status')).toBe(1)
    await ai(cwd, 'pull')
    expect(hookDirectories()).toHaveLength(1)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('配置文件已经提交进 git：不写，提示怎么办', async () => {
    const team = teamRepository(FILES)
    const { cwd } = await connect({ team, files: { [hookFileOf('cursor')]: '{ "version": 1 }\n' } })
    await approveAll(cwd)
    const { stderr } = await ai(cwd, 'pull')
    expect(stderr).toContain('.cursor/hooks.json 移出 git')
    expect(read(cwd, hookFileOf('cursor'))).toBe('{ "version": 1 }\n')
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(true)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
  })

  it.each(TOOL_IDS)('只卸载 %s：它的 hook 一起撤掉，别的不动', async (tool) => {
    const { cwd } = await connected()
    await ai(cwd, 'uninstall', '--tool', tool)
    for (const other of TOOL_IDS) {
      expect(hasFile(cwd, hookFileOf(other)), other).toBe(other !== tool)
    }
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    await ai(cwd, 'install', '--tool', tool)
    expect(hasFile(cwd, hookFileOf(tool))).toBe(true)
  })

  it('Codex 要在它自己那里再信任一次：写进去的时候提醒，没变化时不提', async () => {
    const { cwd, pull } = await connected()
    expect(pull.stderr).toContain('在 Codex 里运行 /hooks 信任新的 hook')
    const again = await ai(cwd, 'pull')
    expect(again.stderr).not.toContain('/hooks')
  })

  it('用 tools 写明发给谁的：别的工具不写，也不警告', async () => {
    const hook = { ...GUARD, matcher: { claude: 'Bash' }, tools: ['claude'] }
    const only = await connected({ 'hooks/guard/hook.json': json(hook) })
    expect(only.pull.stderr).toBe('')
    expect(hasFile(only.cwd, hookFileOf('cursor'))).toBe(false)
    const { tools: _tools, ...open } = hook
    const missing = await connected({ 'hooks/guard/hook.json': json(open) })
    expect(missing.pull.stderr).toContain('matcher 里补上 cursor')
  })

  it('升级前接入的（账本里没有 hooks、配置里没有项目目录）：pull 补上，别的不动', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const data = projectData(home.current)
    const edit = (file: string, key: string) => {
      const target = `${data}/${file}`
      const content = JSON.parse(read(home.current, target)) as Record<string, unknown>
      write(home.current, target, json({ ...content, [key]: undefined }))
    }
    edit('state.json', 'hooks')
    edit('config.json', 'root')
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
    await approveAll(cwd)
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues).toEqual([])
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(true)
    const config = JSON.parse(read(home.current, `${data}/config.json`)) as object
    expect(config).toMatchObject({ root: cwd })
  })

  it('按角色分发：只给选了的人', async () => {
    const team = teamRepository({
      'rules/a.md': 'a\n',
      'roles/web/hooks/greet/hook.json': json(GREET),
    })
    const { cwd } = await connect({ team })
    const nothing = await ai(cwd, 'approve')
    expect(nothing.stdout).toContain('没有要同意的')
    await ai(cwd, 'role', 'web')
    await approveAll(cwd)
    await ai(cwd, 'pull')
    expect(read(cwd, hookFileOf('claude'))).toContain('ruleo-hook greet')
  })
})

describe('worktree', () => {
  it('Claude Code 和 Codex 写进主检出，几个 worktree 共用；最后一个离开的才撤掉', async () => {
    const { cwd, team } = await connected()
    const linked = path.join(project({}), 'linked')
    git(cwd, 'worktree', 'add', '--quiet', linked)
    const shared = [hookFileOf('claude'), hookFileOf('codex')]
    const before = shared.map((file) => read(cwd, file))
    await ai(linked, 'init', team)
    expect(await exitCodeOf(linked, 'pull')).toBe(0)
    // 同意过的不用再同意，条目一样、没有多加一份
    expect(shared.map((file) => read(cwd, file))).toEqual(before)
    expect(hasFile(linked, hookFileOf('claude'))).toBe(false)
    expect(hasFile(linked, hookFileOf('cursor'))).toBe(true)
    expect(hasFile(linked, '.codex')).toBe(true)
    for (const directory of [cwd, linked]) {
      expect(git(directory, 'status', '--porcelain')).toBe('')
      expect(await exitCodeOf(directory, 'status')).toBe(0)
    }

    const first = await ai(cwd, 'uninstall')
    expect(first.stderr).toContain('别的 worktree 还在用')
    expect(shared.map((file) => read(cwd, file))).toEqual(before)
    expect(git(cwd, 'status', '--porcelain')).toBe('')
    expect(hookDirectories()).toHaveLength(1)
    await ai(linked, 'uninstall')
    for (const file of shared) expect(hasFile(cwd, file), file).toBe(false)
    expect(hookDirectories()).toEqual([])
  })

  it('一个 worktree 更新了 hook：另一个不会当成是你改的', async () => {
    const { cwd, team } = await connected()
    const linked = path.join(project({}), 'linked')
    git(cwd, 'worktree', 'add', '--quiet', linked)
    await ai(linked, 'init', team)
    await ai(linked, 'pull')
    changeTeam(team, { 'hooks/guard/scan.sh': 'echo v2\n' })
    await ai(linked, 'pull')
    await approveAll(linked)
    await ai(linked, 'pull')
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues).toEqual([])
    expect(read(cwd, hookFileOf('claude')).match(/ruleo-hook guard/gu)).toHaveLength(1)
    expect(hookDirectories()).toHaveLength(1)
  })

  it('worktree 没卸载就删了：不再算在用', async () => {
    const { cwd, team } = await connected()
    const linked = path.join(project({}), 'linked')
    git(cwd, 'worktree', 'add', '--quiet', linked)
    await ai(linked, 'init', team)
    await ai(linked, 'pull')
    git(cwd, 'worktree', 'remove', '--force', linked)
    await ai(cwd, 'uninstall')
    expect(hasFile(cwd, hookFileOf('claude'))).toBe(false)
    expect(hookDirectories()).toEqual([])
  })
})

describe('团队仓库写错了', () => {
  it('一次报出全部', async () => {
    const team = teamRepository({
      'hooks/Bad_Name/hook.json': json(GREET),
      'hooks/empty/run.sh': 'x\n',
      'hooks/broken/hook.json': '{',
      'hooks/event/hook.json': json({ ...GREET, event: 'sessionStart' }),
      'hooks/lines/hook.json': json({ ...GREET, command: 'a\nb' }),
      'hooks/typo/hook.json': json({ ...GREET, timeOut: 3 }),
      'hooks/matcher/hook.json': json({ ...GUARD, matcher: 'Bash' }),
      'hooks/useless/hook.json': json({ ...GREET, matcher: { claude: 'startup' } }),
    })
    const { error } = await aiJson(workspaceProject(), 'init', team)
    expect(error?.code).toBe('AI_TEAM_INVALID')
    for (const text of [
      'hooks/Bad_Name：目录名只能用小写字母、数字和 -',
      'hooks/empty/hook.json：每个 hook 目录里要有 hook.json',
      'hooks/broken/hook.json：不是合法的 JSON',
      'hooks/event/hook.json：event 写 SessionStart',
      'hooks/lines/hook.json：command 写成一行命令',
      'hooks/typo/hook.json：去掉 timeOut',
      'hooks/matcher/hook.json：matcher 按工具分别写',
      'hooks/useless/hook.json：去掉 matcher',
    ]) {
      expect(error?.message).toContain(text)
    }
  })
})
