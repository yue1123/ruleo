/**
 * 读团队仓库：和工具无关的一份源。布局照 teamai（MCP 用 JSON 而不是 YAML，免得多一个依赖）：
 *
 *   rules/<名字>.md                   一条规则；frontmatter 里可以写 paths: 只对某些文件生效
 *   skills/<名字>/SKILL.md（和其他文件）  一个 skill，frontmatter 要有 name 和 description
 *   mcp/mcp.json                       { "servers": [{ name, transport, command, args, env, url, headers, tools, timeout }] }
 *   hooks/<名字>/hook.json（和脚本）    一个 hook，见 hooks.ts
 *   roles/<角色>/                      里面也是 rules/、skills/、mcp/、hooks/，只给选了这个角色的人；根目录的给所有人
 *
 * 写错的地方一次全部报出来（第一行是改法），一个文件都不改：缺了一份规则就会把已经同步出去的副本当成团队删了。
 */

import path from 'node:path'
import { stat, readdir, readFile } from 'node:fs/promises'

import type { McpServer } from './mcp.ts'
import type { TeamRule } from './rules.ts'
import type { TeamHook, HookFile } from './hooks.ts'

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
  files: Map<string, Buffer>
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
  const entries = await entriesOf(path.join(directory, 'roles'))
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

async function entriesOf(directory: string) {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function readRules({ root, prefix, problems }: Reading): Promise<TeamRule[]> {
  const rules: TeamRule[] = []
  const entries = await entriesOf(path.join(root, prefix, 'rules'))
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

async function readSkills({ root, prefix, problems }: Reading): Promise<TeamSkill[]> {
  const skills: TeamSkill[] = []
  const entries = await entriesOf(path.join(root, prefix, 'skills'))
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const origin = `${prefix}skills/${entry.name}`
    const directory = path.join(root, origin)
    const files = new Map<string, Buffer>()
    await collect(directory, '', files)
    const skill = files.get('SKILL.md')
    if (skill === undefined) {
      problems.push(`${origin}/SKILL.md：每个 skill 目录里要有 SKILL.md`)
      continue
    }
    const { data } = parseFrontmatter(skill.toString('utf8'))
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

async function collect(directory: string, prefix: string, files: Map<string, Buffer>) {
  const entries = await entriesOf(directory)
  for (const entry of entries) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) await collect(path.join(directory, entry.name), relative, files)
    else if (entry.isFile()) files.set(relative, await readFile(path.join(directory, entry.name)))
  }
}

async function readHooks({ root, prefix, problems }: Reading): Promise<TeamHook[]> {
  const hooks: TeamHook[] = []
  const entries = await entriesOf(path.join(root, prefix, 'hooks'))
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const origin = `${prefix}hooks/${entry.name}`
    const contents = new Map<string, Buffer>()
    await collect(path.join(root, origin), '', contents)
    const files = new Map<string, HookFile>()
    for (const [relative, content] of contents) {
      const { mode } = await stat(path.join(root, origin, relative))
      files.set(relative, { content, isExecutable: (mode & 0o111) !== 0 })
    }
    const hook = parseHook(entry.name, origin, files, problems)
    if (hook !== undefined) hooks.push(hook)
  }
  return hooks.toSorted((a, b) => compare(a.name, b.name))
}

async function readMcp({ root, prefix, problems }: Reading): Promise<McpServer[]> {
  const origin = `${prefix}mcp/mcp.json`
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
