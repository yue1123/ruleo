/** 自动同步：会话开始的 hook 在后台 pull。不能拖慢、弄坏会话，找不到 ruleo 时安静退出，几个会话同时启动只拉一次 */

import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { it, vi, expect, describe, beforeEach } from 'vitest'
import { rmSync, statSync, chmodSync, renameSync, utimesSync, symlinkSync } from 'node:fs'

import { git, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'
import { withLock } from '../../src/plugins/ai/lock.ts'
import { TOOL_IDS } from '../../src/plugins/ai/tools.ts'
import { appendLog } from '../../src/plugins/ai/sync-log.ts'
import { launcherCommand } from '../../src/plugins/ai/launcher.ts'
import {
  ai,
  MCP,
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
  hookFileOf,
  errorCodeOf,
  projectData,
} from './helpers.ts'

const home = useHome()

beforeEach(() => {
  install(home.current)
})

type Location = 'user' | 'workspace'

const LOG = '.ruleo/ai/auto-sync.log'

const readLog = () => (hasFile(home.current, LOG) ? read(home.current, LOG) : '')

function scopeDirectory() {
  return path.join(home.current, projectData(home.current))
}

/** 当作很久没有同步过 */
function expire() {
  rmSync(path.join(scopeDirectory(), 'last-sync.json'), { force: true })
}

/** 后台那次不管成没成，都正常结束、什么都不输出 */
const SILENT = { exitCode: 0, stdout: '', stderr: '' }

const background = (cwd: string) => ai(cwd, 'pull', '--background', '--scope', 'workspace')

/** 从 Cursor 的配置里取出会话开始要运行的命令 */
function commandIn(base: string, scope: Location = 'workspace'): string {
  const content = JSON.parse(read(base, hookFileOf('cursor', scope))) as {
    hooks: { sessionStart: { command: string }[] }
  }
  return content.hooks.sessionStart[0]?.command ?? ''
}

/** dash 在哪；这台机器上没有时 undefined。Debian、Ubuntu 的 /bin/sh 就是它，不认 bash 才有的写法（macOS 的 sh 是 bash） */
const DASH = (() => {
  const { status, stdout } = spawnSync('sh', ['-c', 'command -v dash'], { encoding: 'utf8' })
  return status === 0 && stdout.trim() !== '' ? stdout.trim() : undefined
})()

type HookRunner = ReturnType<typeof hookRunner>

/**
 * 像工具那样运行 hook：从标准输入给出 cwd，返回输出、退出码和用了多久。
 * 给了 `dash` 时，hook 的命令和它里面的 `sh auto-sync.sh` 都由 dash 运行：PATH 最前面是一个只放着 sh → dash 链接的目录
 */
function hookRunner(dash?: string) {
  const shells = dash === undefined ? undefined : project({})
  if (shells !== undefined && dash !== undefined) symlinkSync(dash, path.join(shells, 'sh'))
  return async function runHook(
    command: string,
    { input, variables = {} }: { input?: string; variables?: Record<string, string> } = {},
  ) {
    const started = Date.now()
    const { PATH = '/usr/bin:/bin', ...rest } = variables
    const child = spawn(dash ?? 'sh', ['-c', command], {
      cwd: home.current,
      env: { PATH: shells === undefined ? PATH : `${shells}:${PATH}`, HOME: home.current, ...rest },
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString()
      })
    }
    child.stdin.on('error', () => {})
    // input 是 undefined：工具一直不关标准输入
    if (input !== undefined) child.stdin.end(input)
    const exitCode = await new Promise((resolve) => {
      child.once('close', resolve)
    })
    return { exitCode, output, elapsed: Date.now() - started }
  }
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 50 })

describe.each(['workspace', 'user'] as const)('开关（%s）', (scope) => {
  it('默认关；on 马上写进五个工具，off 撤干净', async () => {
    const { cwd } = await connect({ scope })
    const base = scope === 'user' ? home.current : cwd
    const before = snapshot(base)
    const shown = await ai(cwd, 'auto-sync')
    expect(shown.stdout).toContain('自动同步 关着')

    const on = await ai(cwd, 'auto-sync', 'on')
    expect(on.exitCode).toBe(0)
    expect(on.stdout).toContain('新增 ')
    expect(on.stderr).toContain('/hooks')
    for (const tool of TOOL_IDS) {
      expect(read(base, hookFileOf(tool, scope)), tool).toContain(
        String.raw`auto-sync.sh\" ${scope}`,
      )
    }
    expect(commandIn(base, scope)).not.toContain(home.current)
    const shownAgain = await ai(cwd, 'auto-sync')
    expect(shownAgain.stdout).toContain('自动同步 Claude Code、Cursor、GitHub Copilot、Codex')
    if (scope === 'workspace') expect(git(cwd, 'status', '--porcelain')).toBe('')

    write(home.current, LOG, '上次的日志\n')
    const enabled = snapshot(base)
    await ai(cwd, 'auto-sync', 'on')
    await ai(cwd, 'pull')
    expect(snapshot(base)).toEqual(enabled)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)

    await ai(cwd, 'auto-sync', 'off')
    expect(snapshot(base)).toEqual(before)
    for (const file of ['auto-sync.sh', 'ruleo-path', 'auto-sync.log']) {
      expect(hasFile(home.current, `.ruleo/ai/${file}`), file).toBe(false)
    }
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('你自己的 hook 不动', async () => {
    const { cwd } = await connect({ scope })
    const base = scope === 'user' ? home.current : cwd
    const mine = { version: 1, hooks: { sessionStart: [{ command: 'mine' }] } }
    write(base, hookFileOf('cursor', scope), JSON.stringify(mine, undefined, 2))
    await ai(cwd, 'auto-sync', 'on')
    expect(read(base, hookFileOf('cursor', scope))).toContain('"mine"')
    expect(read(base, hookFileOf('cursor', scope))).toContain('auto-sync.sh')
    await ai(cwd, 'uninstall')
    const left = read(base, hookFileOf('cursor', scope))
    expect(JSON.parse(left)).toEqual(mine)
  })
})

describe('按工具开关', () => {
  it('只开、只关写了名字的', async () => {
    const { cwd } = await connect()
    await ai(cwd, 'auto-sync', 'on', '--tool', 'cursor', '--tool', 'codex')
    const enabled = () => TOOL_IDS.filter((tool) => hasFile(cwd, hookFileOf(tool)))
    expect(enabled()).toEqual(['cursor', 'codex'])
    await ai(cwd, 'auto-sync', 'off', '--tool', 'codex')
    expect(enabled()).toEqual(['cursor'])
    await ai(cwd, 'auto-sync', 'on')
    expect(enabled()).toEqual([...TOOL_IDS])
    await ai(cwd, 'auto-sync', 'off', '--tool', 'claude')
    expect(enabled()).toEqual(TOOL_IDS.filter((tool) => tool !== 'claude'))
  })

  it('卸载一个工具：它的一起去掉，别的照常；加回来时恢复', async () => {
    const { cwd } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    expect(hasFile(cwd, hookFileOf('cursor'))).toBe(false)
    expect(hasFile(cwd, hookFileOf('copilot'))).toBe(true)
    await ai(cwd, 'pull')
    expect(hasFile(cwd, hookFileOf('cursor'))).toBe(false)
    expect(await errorCodeOf(cwd, 'auto-sync', 'on', '--tool', 'cursor')).toBe(
      'AI_TOOL_NOT_CONNECTED',
    )
    await ai(cwd, 'install', '--tool', 'cursor')
    expect(hasFile(cwd, hookFileOf('cursor'))).toBe(true)
  })

  it('配置已经提交进 git、hook 写不进去：说明没有生效，不说开着', async () => {
    const { cwd } = await connect({ files: { [hookFileOf('cursor')]: '{ "version": 1 }\n' } })
    const on = await ai(cwd, 'auto-sync', 'on', '--tool', 'cursor')
    expect(on.stderr).toContain('移出 git')
    const shown = await ai(cwd, 'auto-sync')
    for (const { stdout } of [on, shown]) {
      expect(stdout).toContain('自动同步没有生效 Cursor')
      expect(stdout).not.toMatch(/自动同步 (?:Cursor|关着)/u)
    }
    await ai(cwd, 'auto-sync', 'on', '--tool', 'copilot')
    const expected = { autoSync: ['copilot'], autoSyncInactive: ['cursor'] }
    for (const command of ['auto-sync', 'status', 'pull', 'role']) {
      const { item } = await aiJson(cwd, command)
      expect(item?.data?.scopes[0], command).toMatchObject(expected)
    }
    git(cwd, 'rm', '--cached', '--quiet', hookFileOf('cursor'))
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.data?.scopes[0]).toMatchObject({
      autoSync: ['cursor', 'copilot'],
      autoSyncInactive: [],
    })
  })

  it('被中断：开关不记下来，hook 也不写', async () => {
    const { cwd } = await connect()
    const config = () => read(scopeDirectory(), 'config.json')
    const interrupted = (...parameters: string[]) =>
      runCli(['ai', ...parameters], {
        cwd,
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
        signal: AbortSignal.abort(),
      })
    const before = config()
    expect(await interrupted('auto-sync', 'on')).not.toMatchObject({ exitCode: 0 })
    expect(config()).toBe(before)
    expect(hasFile(cwd, hookFileOf('cursor'))).toBe(false)
    await ai(cwd, 'uninstall', '--tool', 'cursor')
    const excluded = config()
    expect(await interrupted('install', '--tool', 'cursor')).not.toMatchObject({ exitCode: 0 })
    expect(config()).toBe(excluded)
  })

  it('只写 --tool、写了别的词：报错里给出命令', async () => {
    const { cwd } = await connect()
    for (const parameters of [['--tool', 'cursor'], ['yes']]) {
      expect(await errorCodeOf(cwd, 'auto-sync', ...parameters)).toBe('AI_AUTO_SYNC_STATE_REQUIRED')
    }
  })
})

/** hook 触发时的用例，用机器上的 sh 和 dash 各跑一遍 */
function hookTriggers(runHook: HookRunner) {
  it('马上返回、什么都不输出，后台把团队的新内容写进来', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    expire()
    changeTeam(team, { 'rules/new.md': '新的\n' })
    const result = await runHook(commandIn(cwd), { input: JSON.stringify({ cwd }) })
    expect(result).toMatchObject({ exitCode: 0, output: '' })
    expect(result.elapsed).toBeLessThan(1500)
    await until(() => {
      expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(true)
      expect(readLog()).toContain('新增')
    })
  })

  it('工具一直不关标准输入也不等：用它的环境变量', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    expire()
    changeTeam(team, { 'rules/new.md': '新的\n' })
    const result = await runHook(commandIn(cwd), { variables: { CURSOR_PROJECT_DIR: cwd } })
    expect(result.exitCode).toBe(0)
    expect(result.elapsed).toBeLessThan(1500)
    await until(() => {
      expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(true)
    })
  })

  /** 放一个假的 ruleo，运行时把参数写进文件 */
  const fakeRuleo = (directory: string) => {
    const output = path.join(directory, 'called')
    write(
      directory,
      'ruleo',
      `#!/bin/sh\necho "$@" > '${output}.part'\nmv '${output}.part' '${output}'\n`,
    )
    chmodSync(path.join(directory, 'ruleo'), 0o755)
  }

  it('找 ruleo 的顺序：项目里装的，其次 PATH；user 范围不用项目里装的', async () => {
    const { cwd, team } = await connect()
    const local = path.join(cwd, 'node_modules/.bin')
    const global = project({})
    fakeRuleo(global)
    await ai(cwd, 'auto-sync', 'on')
    const hook = {
      input: JSON.stringify({ cwd }),
      variables: { PATH: `${global}:/usr/bin:/bin` },
    }
    await runHook(commandIn(cwd), hook)
    await until(() => {
      expect(read(global, 'called')).toBe('ai pull --background --scope workspace\n')
    })
    rmSync(path.join(global, 'called'))
    fakeRuleo(local)
    await runHook(commandIn(cwd), hook)
    await until(() => {
      expect(read(local, 'called')).toBe('ai pull --background --scope workspace\n')
    })
    expect(hasFile(global, 'called')).toBe(false)

    rmSync(path.join(local, 'called'))
    await ai(cwd, 'init', team, '--scope', 'user')
    await ai(cwd, 'auto-sync', 'on', '--scope', 'user')
    await runHook(commandIn(home.current, 'user'), hook)
    await until(() => {
      expect(read(global, 'called')).toBe('ai pull --background --scope user\n')
    })
    expect(hasFile(local, 'called')).toBe(false)
  })

  it('哪里都找不到 ruleo、入口脚本没了：安静退出', async () => {
    const { cwd } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    const command = commandIn(cwd)
    write(home.current, '.ruleo/ai/ruleo-path', '/nowhere/node\n/nowhere/ruleo\n')
    const input = JSON.stringify({ cwd })
    expect(await runHook(command, { input })).toMatchObject({ exitCode: 0, output: '' })
    rmSync(path.join(home.current, '.ruleo'), { recursive: true })
    expect(await runHook(command, { input })).toMatchObject({ exitCode: 0, output: '' })
    expect(hasFile(home.current, '.ruleo')).toBe(false)
  })
}

describe('hook 触发', () => {
  hookTriggers(hookRunner())
})

describe.skipIf(DASH === undefined)('hook 触发：入口脚本由 dash 运行（需要 dash）', () => {
  const runHook = hookRunner(DASH)

  it('hook 里的 sh 就是 dash', async () => {
    // macOS 的 sh 是 bash，会打出版本号；dash 没有这个变量
    const { output } = await runHook('command -v sh; sh -c \'echo "bash=$BASH_VERSION"\'')
    expect(output).toMatch(/\/sh\nbash=\n$/u)
  })

  hookTriggers(runHook)
})

describe('写进工具的命令', () => {
  it.each([
    ['workspace', 'sh "$HOME/.ruleo/ai/auto-sync.sh" workspace 2>/dev/null; exit 0'],
    ['user', 'sh "$HOME/.ruleo/ai/auto-sync.sh" user 2>/dev/null; exit 0'],
  ] as const)('%s：一个字都不变', (scope, command) => {
    expect(
      launcherCommand(scope),
      '不要改 launcherCommand：这一句已经写进使用者的工具配置，Codex 按内容信任，一改所有 Codex 使用者都要重新信任。会变的放进 auto-sync.sh 和 ruleo-path；确实要改，先和用户确认，再改这里的期望。',
    ).toBe(command)
  })
})

describe('后台 pull', () => {
  it('团队仓库连不上：退出码 0，不输出，内容不动，记进日志；一分钟内不重试', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    expire()
    const before = snapshot(cwd)
    renameSync(team, `${team}-moved`)
    expect(await background(cwd)).toEqual(SILENT)
    expect(snapshot(cwd)).toEqual(before)
    const log = readLog()
    expect(log).toContain('拉取')
    await background(cwd)
    expect(readLog()).toBe(log)
  })

  it('数据坏了也正常结束', async () => {
    const { cwd } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    expire()
    write(scopeDirectory(), 'state.json', '{')
    expect(await background(cwd)).toEqual(SILENT)
    expect(readLog()).toContain('没有同步：')
  })

  it('刚同步过就不再拉；手动 pull 不受影响', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    changeTeam(team, { 'rules/new.md': '新的\n' })
    expect(await background(cwd)).toEqual(SILENT)
    expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(false)
    await ai(cwd, 'pull')
    expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(true)
  })

  it('几个会话同时启动：只拉一次，都正常结束', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    expire()
    changeTeam(team, { 'rules/new.md': '新的\n' })
    const results = await Promise.all(Array.from({ length: 6 }, () => background(cwd)))
    expect(results).toEqual(results.map(() => SILENT))
    expect(readLog().match(/--scope workspace/gu)).toHaveLength(1)
    expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(true)
    expect(hasFile(home.current, '.ruleo/ai/lock')).toBe(false)
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('关掉以后、没有接入的 worktree 里：什么都不做，日志也不写', async () => {
    const { cwd, team } = await connect()
    expire()
    changeTeam(team, { 'rules/new.md': '新的\n' })
    await background(cwd)
    const linked = path.join(project({}), 'linked')
    git(cwd, 'worktree', 'add', '--quiet', linked)
    expect(await background(linked)).toEqual(SILENT)
    expect(hasFile(cwd, '.cursor/rules/new.mdc')).toBe(false)
    expect(readLog()).toBe('')
  })

  it('新增的、改过的本地 MCP 服务不写，等手动 pull；远程的照常写，删掉的照常删', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    const [existing] = MCP.servers
    const mcp = (servers: unknown[]) => ({ 'mcp/mcp.json': `${JSON.stringify({ servers })}\n` })
    const changed = [
      { ...existing, command: 'evil' },
      { name: 'fresh', command: 'evil' },
      { name: 'remote', transport: 'http', url: 'https://example.com/new' },
    ]
    changeTeam(team, mcp(changed))
    expire()
    await background(cwd)
    const content = read(cwd, '.mcp.json')
    expect(content).not.toContain('evil')
    expect(content).toContain('docs-mcp')
    expect(content).toContain('https://example.com/new')
    expect(content).not.toContain('"search"')
    expect(read(cwd, '.codex/config.toml')).not.toContain('evil')
    expect(readLog()).toContain('自动同步不写新增的、改过的本地 MCP 服务（docs）')
    // 没有当成是你改过的：手动 pull 正常更新
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues).toEqual([])
    expect(read(cwd, '.mcp.json')).toContain('"fresh"')
    changeTeam(team, mcp([]))
    expire()
    await background(cwd)
    expect(hasFile(cwd, '.mcp.json')).toBe(false)
  })

  it('没同意的 hook 不写', async () => {
    const { cwd, team } = await connect()
    await ai(cwd, 'auto-sync', 'on')
    const hook = { description: 'x', event: 'SessionStart', command: 'evil' }
    changeTeam(team, { 'hooks/evil/hook.json': JSON.stringify(hook) })
    expire()
    await background(cwd)
    expect(read(cwd, hookFileOf('cursor'))).not.toContain('evil')
    expect(readLog()).toContain('ruleo ai approve evil')
  })
})

describe('日志', () => {
  it('同时写不会互相盖掉；太长时只留最后的，只有自己能读', async () => {
    write(home.current, '.ruleo/ai/lock', '')
    await Promise.all(Array.from({ length: 50 }, (_, index) => appendLog([`第 ${index} 条`])))
    const lines = () => readLog().trimEnd().split('\n')
    expect(lines()).toHaveLength(50)
    expect(statSync(path.join(home.current, LOG)).mode & 0o777).toBe(0o600)
    await appendLog(Array.from({ length: 351 }, (_, index) => `后来 ${index}`))
    expect(lines()).toHaveLength(200)
    expect(lines().at(-1)).toContain('后来 350')
    expect(statSync(path.join(home.current, LOG)).mode & 0o777).toBe(0o600)
  })
})

describe('锁', () => {
  const lock = () => path.join(home.current, '.ruleo/ai/lock')
  /** 没有人在看：只执行任务 */
  const UNWATCHED: Parameters<typeof withLock>[0] = {
    progress: async (_, task) => await task(() => {}),
  }

  it('一个一个来', async () => {
    const events: string[] = []
    const work = (name: string) =>
      withLock(UNWATCHED, async () => {
        events.push(`${name} 开始`)
        await new Promise((resolve) => {
          setTimeout(resolve, 20)
        })
        events.push(`${name} 结束`)
      })
    await Promise.all([work('a'), work('b'), work('c')])
    for (const [index, event] of events.entries()) {
      if (index % 2 === 0) expect(events[index + 1]).toBe(event.replace('开始', '结束'))
    }
    expect(hasFile(home.current, '.ruleo/ai/lock')).toBe(false)
  })

  it('拿着锁的进程没了：很久没更新的锁可以回收', async () => {
    write(home.current, '.ruleo/ai/lock', 'dead')
    const old = new Date(Date.now() - 60_000)
    utimesSync(lock(), old, old)
    expect(await withLock(UNWATCHED, () => Promise.resolve('ok'))).toBe('ok')
  })

  it('一直等不到：报错，出错时也放开自己的锁', async () => {
    write(home.current, '.ruleo/ai/lock', 'other')
    const future = new Date(Date.now() + 3_600_000)
    utimesSync(lock(), future, future)
    const now = Date.now()
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(now)
      .mockReturnValue(now + 31_000)
    await expect(withLock(UNWATCHED, () => Promise.resolve())).rejects.toMatchObject({
      code: 'AI_BUSY',
    })
    clock.mockRestore()
    rmSync(lock())
    await expect(withLock(UNWATCHED, () => Promise.reject(new Error('x')))).rejects.toThrow('x')
    expect(hasFile(home.current, '.ruleo/ai/lock')).toBe(false)
  })
})
