/**
 * 读团队仓库：和工具无关的一份源。布局照 teamai（MCP 用 JSON 而不是 YAML，免得多一个依赖）：
 *
 *   rules/<名字>.md                   一条规则；frontmatter 里可以写 paths: 只对某些文件生效
 *   skills/<名字>/SKILL.md（和其他文件）  一个 skill，frontmatter 要有 name 和 description
 *   mcp/mcp.json                       { "servers": [{ name, transport, command, args, env, url, headers, tools, timeout }] }
 *   hooks/<名字>/hook.json（和脚本）    一个 hook，见 hooks.ts
 *   roles/<角色>/                      里面也是 rules/、skills/、mcp/、hooks/，只给选了这个角色的人；根目录的给所有人
 *
 * 符号链接不跟着读，也不悄悄跳过：它可能指到使用者机器上的别处，跳过的话 skill 会缺一个文件。
 *
 * 写错的地方一次全部报出来（第一行是改法），一个文件都不改：缺了一份规则就会把已经同步出去的副本当成团队删了。
 */

import path from 'node:path'
import { stat, lstat, readdir, readFile } from 'node:fs/promises'

import type { McpServer } from './mcp.ts'
import type { TeamRule } from './rules.ts'
import type { TeamHook, TeamFile } from './hooks.ts'

import { isRecord } from './mcp.ts'
import { parseHook } from './hooks.ts'
import { parseRule } from './rules.ts'
import { compare } from './compare.ts'
import { UsageError } from '../../index.ts'
import { parseFrontmatter } from './frontmatter.ts'
import { TOOL_IDS, isToolId, TRANSPORTS } from './tools.ts'

interface TeamSkill {
  name: string
  /** 在团队仓库里的位置：`skills/<名字>`、`roles/<角色>/skills/<名字>` */
  origin: string
  /** 相对 skill 目录的路径（用 `/` 分隔）→ 内容 */
  files: Map<string, TeamFile>
}

export interface TeamContent {
  rules: TeamRule[]
  skills: TeamSkill[]
  mcp: McpServer[]
  hooks: TeamHook[]
}

interface TeamRole {
  name: string
  content: TeamContent
}

export interface Team {
  /** 根目录的：给所有人 */
  shared: TeamContent
  /** 只给各个角色的，按名字排序 */
  roles: TeamRole[]
}

const NAME = /^[\w.-]+$/u
const SERVER_NAME = /^[\w-]+$/u

export async function readTeam(directory: string): Promise<Team> {
  const problems: string[] = []
  const shared = await readContent({ root: directory, prefix: '', problems })
  const roles: TeamRole[] = []
  const entries = await entriesOf({ root: directory, prefix: '', problems }, 'roles')
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  for (const name of names.toSorted(compare)) {
    if (NAME.test(name)) {
      const prefix = `roles/${name}/`
      const content = await readContent({ root: directory, prefix, problems })
      roles.push({ name, content })
    } else {
      problems.push(`roles/${name}：角色的目录名只能用字母、数字、. _ -`)
    }
  }
  if (problems.length > 0) {
    throw new UsageError(
      [
        `在团队仓库里改好下面这些地方、提交以后重试（${directory}）：`,
        ...problems.map((problem) => `  - ${problem}`),
      ].join('\n'),
      { code: 'AI_TEAM_INVALID' },
    )
  }
  return { shared, roles }
}

/** 读其中一组：根目录的，或一个角色的 */
interface Reading {
  root: string
  /** 这一组在团队仓库里的位置：空的，或 `roles/<角色>/` */
  prefix: string
  problems: string[]
}

async function readContent(reading: Reading): Promise<TeamContent> {
  return {
    rules: await readRules(reading),
    skills: await readSkills(reading),
    mcp: await readMcp(reading),
    hooks: await readHooks(reading),
  }
}

/** 一个目录里有什么（`relative` 相对这一组）：没有这个目录时是空的，里面的符号链接和带控制字符的名字记成问题 */
async function entriesOf({ root, prefix, problems }: Reading, relative: string) {
  const origin = `${prefix}${relative}`
  if (await isLink({ root, problems }, origin)) return []
  let entries
  try {
    entries = await readdir(path.join(root, origin), { withFileTypes: true })
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === 'ENOTDIR') problems.push(`${origin}：换成目录，现在是一个文件`)
    if (code === 'ENOENT' || code === 'ENOTDIR') return []
    throw error
  }
  return entries.filter((entry) => {
    // Finder 打开目录就会留下它：算进去的话，看一眼 hook 的脚本就成了新版本
    if (entry.name === '.DS_Store') return false
    if (entry.isSymbolicLink()) {
      problems.push(linkProblem(`${origin}/${entry.name}`))
      return false
    }
    // 换行会在 .git/info/exclude 里变成另一行，转义序列会在终端里藏起别的内容
    if (!/\p{Cc}/u.test(entry.name)) return true
    problems.push(`${origin} 里的 ${JSON.stringify(entry.name)}：改名，文件名里不能有控制字符`)
    return false
  })
}

function linkProblem(origin: string): string {
  return `${origin}：换成真的文件或目录，ruleo 不跟着符号链接读`
}

async function isLink({ root, problems }: Pick<Reading, 'problems' | 'root'>, origin: string) {
  try {
    const stats = await lstat(path.join(root, origin))
    if (!stats.isSymbolicLink()) return false
  } catch {
    return false
  }
  problems.push(linkProblem(origin))
  return true
}

async function readRules(reading: Reading): Promise<TeamRule[]> {
  const { root, prefix, problems } = reading
  const rules: TeamRule[] = []
  const entries = await entriesOf(reading, 'rules')
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue
    const name = entry.name.slice(0, -'.md'.length)
    if (!NAME.test(name)) {
      problems.push(`${prefix}rules/${entry.name}：文件名只能用字母、数字、. _ -`)
      continue
    }
    const origin = `${prefix}rules/${entry.name}`
    const source = await readFile(path.join(root, origin), 'utf8')
    rules.push(parseRule(name, source, origin))
  }
  return rules.toSorted((a, b) => compare(a.name, b.name))
}

async function readSkills(reading: Reading): Promise<TeamSkill[]> {
  const { prefix, problems } = reading
  const skills: TeamSkill[] = []
  const entries = await entriesOf(reading, 'skills')
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const origin = `${prefix}skills/${entry.name}`
    const files = new Map<string, TeamFile>()
    await collect(reading, `skills/${entry.name}`, '', files)
    const skill = files.get('SKILL.md')
    if (skill === undefined) {
      problems.push(`${origin}/SKILL.md：每个 skill 目录里要有 SKILL.md`)
      continue
    }
    const { data } = parseFrontmatter(skill.content.toString('utf8'))
    for (const field of ['name', 'description']) {
      const value = data[field]
      if (typeof value !== 'string' || value === '') {
        problems.push(`${origin}/SKILL.md：在 frontmatter 里写上 ${field}`)
      }
    }
    skills.push({ name: entry.name, origin, files })
  }
  return skills.toSorted((a, b) => compare(a.name, b.name))
}

/** 目录里的全部文件：相对路径 → 内容和能不能直接执行 */
async function collect(
  reading: Reading,
  directory: string,
  prefix: string,
  files: Map<string, TeamFile>,
) {
  const entries = await entriesOf(reading, directory)
  for (const entry of entries) {
    const relative = `${prefix}${entry.name}`
    const inside = `${directory}/${entry.name}`
    if (entry.isDirectory()) await collect(reading, inside, `${relative}/`, files)
    if (!entry.isFile()) continue
    const file = path.join(reading.root, reading.prefix, inside)
    const { mode } = await stat(file)
    files.set(relative, { content: await readFile(file), isExecutable: (mode & 0o111) !== 0 })
  }
}

async function readHooks(reading: Reading): Promise<TeamHook[]> {
  const { prefix, problems } = reading
  const hooks: TeamHook[] = []
  const entries = await entriesOf(reading, 'hooks')
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const origin = `${prefix}hooks/${entry.name}`
    const files = new Map<string, TeamFile>()
    await collect(reading, `hooks/${entry.name}`, '', files)
    const hook = parseHook(entry.name, origin, files, problems)
    if (hook !== undefined) hooks.push(hook)
  }
  return hooks.toSorted((a, b) => compare(a.name, b.name))
}

async function readMcp({ root, prefix, problems }: Reading): Promise<McpServer[]> {
  const origin = `${prefix}mcp/mcp.json`
  const reading = { root, problems }
  if ((await isLink(reading, `${prefix}mcp`)) || (await isLink(reading, origin))) return []
  let text: string
  try {
    text = await readFile(path.join(root, origin), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    problems.push(`${origin}：不是合法的 JSON（${(error as Error).message}）`)
    return []
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.servers)) {
    problems.push(`${origin}：写成 { "servers": [ … ] }`)
    return []
  }
  const servers: McpServer[] = []
  const seen = new Set<string>()
  for (const [index, item] of parsed.servers.entries()) {
    const where = `${origin} 的 servers[${String(index)}]`
    const server = toServer(item, where, problems)
    if (server === undefined) continue
    if (seen.has(server.name)) {
      problems.push(`${where}：名字 ${server.name} 重复了，改成不同的名字`)
      continue
    }
    seen.add(server.name)
    servers.push({ ...server, origin })
  }
  return servers
}

function isStringList(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isStringRecord(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string')
}

/** 每条检查：写错时返回改法 */
const SERVER_CHECKS: ((item: Record<string, unknown>, transport: unknown) => string | undefined)[] =
  [
    (item) =>
      typeof item.name === 'string' && SERVER_NAME.test(item.name)
        ? undefined
        : 'name 只能用字母、数字、_ -',
    (_item, transport) =>
      (TRANSPORTS as readonly unknown[]).includes(transport)
        ? undefined
        : 'transport 写 stdio、http 或 sse',
    (item, transport) =>
      transport === 'stdio' && typeof item.command !== 'string'
        ? 'stdio 的服务要写 command'
        : undefined,
    (item, transport) =>
      transport === 'stdio' || typeof item.url === 'string'
        ? undefined
        : `${String(transport)} 的服务要写 url`,
    (item) =>
      item.args === undefined || isStringList(item.args) ? undefined : 'args 写成字符串数组',
    (item) =>
      item.env === undefined || isStringRecord(item.env) ? undefined : 'env 写成值都是字符串的对象',
    (item) =>
      item.headers === undefined || isStringRecord(item.headers)
        ? undefined
        : 'headers 写成值都是字符串的对象',
    (item) =>
      item.tools === undefined ||
      (isStringList(item.tools) && (item.tools as string[]).every((tool) => isToolId(tool)))
        ? undefined
        : `tools 只能写 ${TOOL_IDS.join('、')}`,
    (item) =>
      item.timeout === undefined || (typeof item.timeout === 'number' && item.timeout > 0)
        ? undefined
        : 'timeout 写成正数（毫秒）',
  ]

function toServer(
  item: unknown,
  where: string,
  problems: string[],
): Omit<McpServer, 'origin'> | undefined {
  if (!isRecord(item)) {
    problems.push(`${where}：写成对象`)
    return undefined
  }
  const transport = item.transport ?? 'stdio'
  const found = SERVER_CHECKS.map((check) => check(item, transport)).filter(
    (problem) => problem !== undefined,
  )
  if (found.length > 0) {
    problems.push(...found.map((problem) => `${where}：${problem}`))
    return undefined
  }
  return {
    name: item.name as string,
    transport: transport as McpServer['transport'],
    command: item.command as string | undefined,
    args: item.args as string[] | undefined,
    env: item.env as Record<string, string> | undefined,
    url: item.url as string | undefined,
    headers: item.headers as Record<string, string> | undefined,
    tools: item.tools as McpServer['tools'],
    timeout: item.timeout as number | undefined,
  }
}
