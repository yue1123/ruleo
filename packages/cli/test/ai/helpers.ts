/* eslint-disable no-template-curly-in-string -- MCP 配置里的 ${变量} 是原样写进文件的占位符，不是模板字符串 */

/**
 * ruleo ai 的用例共用：临时的家目录（HOME 指过去，「装了哪些工具」「~/.ruleo/ai」都在里面）、
 * 团队仓库（真实的 git 仓库，init 时真实克隆）、项目（真实的 git 仓库，看得到 .git/info/exclude）。
 */

import path from 'node:path'
import { PassThrough } from 'node:stream'
import { vi, afterEach, beforeEach } from 'vitest'
import { stripVTControlCharacters } from 'node:util'
import { rmSync, mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

import type { Terminal } from '../../src/index.ts'
import type { ToolId } from '../../src/plugins/ai/tools.ts'
import type { AiJson } from '../../src/plugins/ai/types.ts'

import { runCli } from '../../src/testing.ts'
import { compareStrings } from '../../src/index.ts'
import { git, project, commitAll } from '../helpers.ts'
import { TOOLS, TOOL_IDS } from '../../src/plugins/ai/tools.ts'

/** 每个用例一个新的家目录：HOME 指向它，os.homedir() 和 git 都用它 */
export function useHome(): { readonly current: string } {
  const holder = { current: '' }
  beforeEach(() => {
    holder.current = project({})
    vi.stubEnv('HOME', holder.current)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  return holder
}

/** 在家目录里建出这些工具的目录，让它们算「装了」 */
export function install(home: string, tools: readonly ToolId[] = TOOL_IDS): void {
  for (const tool of tools) mkdirSync(path.join(home, TOOLS[tool].home), { recursive: true })
}

export const STYLE_RULE = "---\npaths:\n  - 'src/**/*.ts'\n---\n\n工具函数用 es-toolkit。\n"
export const COMMIT_RULE = '提交信息用 Conventional Commits。\n'
export const DEPLOY_SKILL =
  '---\nname: deploy\ndescription: 部署到预览环境\n---\n\n先跑 pnpm verify。\n'

export const MCP = {
  servers: [
    { name: 'docs', command: 'npx', args: ['-y', 'docs-mcp'], env: { TOKEN: '${DOCS_TOKEN}' } },
    { name: 'search', transport: 'http', url: 'https://example.com/mcp', tools: ['claude'] },
  ],
}

const TEAM_FILES: Record<string, string> = {
  'rules/style.md': STYLE_RULE,
  'rules/commit.md': COMMIT_RULE,
  'skills/deploy/SKILL.md': DEPLOY_SKILL,
  'skills/deploy/scripts/run.sh': 'echo deploy\n',
  'mcp/mcp.json': `${JSON.stringify(MCP, undefined, 2)}\n`,
}

/** 团队仓库：写好文件、提交到 main */
export function teamRepository(files: Record<string, string> = TEAM_FILES): string {
  const directory = project(files)
  commitAll(directory)
  return directory
}

/** 改团队仓库（undefined 是删掉）再提交一次，像别人推了新的提交 */
export function changeTeam(directory: string, files: Record<string, string | undefined>): void {
  for (const [file, content] of Object.entries(files)) {
    if (content === undefined) rmSync(path.join(directory, file), { force: true })
    else write(directory, file, content)
  }
  git(directory, 'add', '--all')
  git(directory, 'commit', '--quiet', '--message', 'change')
}

/** 项目：一个 git 仓库，根目录有 package.json */
export function workspaceProject(files: Record<string, string> = {}): string {
  const directory = project({ 'package.json': '{ "name": "app" }\n', ...files })
  commitAll(directory)
  return directory
}

export function read(directory: string, file: string): string {
  return readFileSync(path.join(directory, file), 'utf8')
}

export function hasFile(directory: string, file: string): boolean {
  return existsSync(path.join(directory, file))
}

export function write(directory: string, file: string, content: string): void {
  mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
  writeFileSync(path.join(directory, file), content)
}

interface JsonItem {
  name: string
  ok: boolean
  data?: AiJson
  issues?: { message: string; file?: string }[]
  error?: { code: string; message: string }
}

/** 记下来给自动同步用的 ruleo：本包的源码入口，Node 直接运行 */
const SELF = {
  node: process.execPath,
  script: path.resolve(import.meta.dirname, '../../src/bin.ts'),
}

/** git 要用的环境变量：不带上运行测试的环境里别的（CI、agent） */
function environment(): Record<string, string | undefined> {
  return { PATH: process.env.PATH, HOME: process.env.HOME }
}

/** 运行 `ruleo ai …`，返回退出码、文字输出和 --json 的那一项 */
export async function ai(cwd: string, ...parameters: string[]) {
  const { exitCode, stdout, stderr } = await runCli(['ai', ...parameters], {
    cwd,
    env: environment(),
    self: SELF,
  })
  return { exitCode, stdout, stderr }
}

/** 接入并同步一次，返回项目和团队仓库 */
export async function connect(
  options: { team?: string; files?: Record<string, string>; scope?: 'user' | 'workspace' } = {},
) {
  const team = options.team ?? teamRepository()
  const cwd = workspaceProject(options.files)
  const scope = options.scope ?? 'workspace'
  for (const command of [['init', team], ['pull']]) {
    const { exitCode, stdout, stderr } = await ai(cwd, ...command, '--scope', scope)
    if (exitCode !== 0) throw new Error(`ruleo ai ${command.join(' ')} 失败：${stdout}${stderr}`)
  }
  return { cwd, team }
}

/** 目录下全部文件 → 内容（`.git` 除外）：比较前后有没有动过一个字节 */
export function snapshot(directory: string): Record<string, string> {
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .filter((file) => !file.split(path.sep).includes('.git') && !file.startsWith('.ruleo'))
    .toSorted(compareStrings)
  return Object.fromEntries(files.map((file) => [file, read(directory, file)]))
}

/** 在假终端里运行：画面里出现 `until` 以后依次按下 keys */
export async function aiInTerminal(
  cwd: string,
  { until, keys }: { until: string; keys: string[] },
  ...parameters: string[]
) {
  const { terminal, input, text } = fakeTerminal()
  const running = runCli(['ai', ...parameters], { cwd, env: environment(), self: SELF, terminal })
  const state = { isDone: false }
  void running.finally(() => {
    state.isDone = true
  })
  while (!text().includes(until) && !state.isDone) {
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
  }
  for (const key of keys) {
    input.write(key)
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }
  const { exitCode, stdout, stderr } = await running
  return { exitCode, stdout, stderr, screen: text() }
}

function fakeTerminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => input })
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 40 })
  let written = ''
  output.setEncoding('utf8').on('data', (chunk: string) => {
    written += chunk
  })
  const terminal = { input, output } as unknown as Terminal
  return { terminal, input, text: () => stripVTControlCharacters(written) }
}

export async function aiJson(cwd: string, ...parameters: string[]) {
  const { exitCode, stdout, stderr } = await runCli(['ai', '--json', ...parameters], {
    cwd,
    env: environment(),
    self: SELF,
  })
  const parsed = JSON.parse(stdout) as {
    ok: boolean
    items?: JsonItem[]
    error?: JsonItem['error']
  }
  const item = parsed.items?.[0]
  return { exitCode, stderr, item, error: item?.error ?? parsed.error }
}

/** 只要退出码 */
export async function exitCodeOf(cwd: string, ...parameters: string[]): Promise<number> {
  const { exitCode } = await ai(cwd, ...parameters)
  return exitCode
}

/** 只要报错的 code */
export async function errorCodeOf(
  cwd: string,
  ...parameters: string[]
): Promise<string | undefined> {
  const { error } = await aiJson(cwd, ...parameters)
  return error?.code
}

/** 只要 issues */
export async function issuesOf(cwd: string, ...parameters: string[]) {
  const { item } = await aiJson(cwd, ...parameters)
  return item?.issues
}
