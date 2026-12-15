/**
 * 读团队仓库：和工具无关的一份源。布局照 teamai（MCP 用 JSON 而不是 YAML，免得多一个依赖）：
 *
 *   rules/<名字>.md                   一条规则；frontmatter 里可以写 paths: 只对某些文件生效
 *   skills/<名字>/SKILL.md（和其他文件）  一个 skill，frontmatter 要有 name 和 description
 *   mcp/mcp.json                       { "servers": [{ name, transport, command, args, env, url, headers, tools, timeout }] }
 *
 * 写错的地方一次全部报出来（第一行是改法），一个文件都不改：缺了一份规则就会把已经同步出去的副本当成团队删了。
 */

import path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'

import type { McpServer } from './mcp.ts'
import type { TeamRule } from './rules.ts'

import { parseRule } from './rules.ts'
import { compare } from './compare.ts'
import { UsageError } from '../../index.ts'
import { TOOL_IDS, isToolId } from './tools.ts'
import { parseFrontmatter } from './frontmatter.ts'

interface TeamSkill {
  name: string
  /** 相对 skill 目录的路径（用 `/` 分隔）→ 内容 */
  files: Map<string, Buffer>
}

export interface TeamContent {
  rules: TeamRule[]
  skills: TeamSkill[]
  mcp: McpServer[]
}

const NAME = /^[\w.-]+$/u
const SERVER_NAME = /^[\w-]+$/u

export async function readTeam(directory: string): Promise<TeamContent> {
  const problems: string[] = []
  const rules = await readRules(directory, problems)
  const skills = await readSkills(directory, problems)
  const mcp = await readMcp(directory, problems)
  if (problems.length > 0) {
    throw new UsageError(
      [
        `在团队仓库里改好下面这些地方、提交以后重试（${directory}）：`,
        ...problems.map((problem) => `  - ${problem}`),
      ].join('\n'),
      { code: 'AI_TEAM_INVALID' },
    )
  }
  return { rules, skills, mcp }
}

async function entriesOf(directory: string) {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function readRules(root: string, problems: string[]): Promise<TeamRule[]> {
  const rules: TeamRule[] = []
  const entries = await entriesOf(path.join(root, 'rules'))
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue
    const name = entry.name.slice(0, -'.md'.length)
    if (!NAME.test(name)) {
      problems.push(`rules/${entry.name}：文件名只能用字母、数字、. _ -`)
      continue
    }
    const source = await readFile(path.join(root, 'rules', entry.name), 'utf8')
    rules.push(parseRule(name, source))
  }
  return rules.toSorted((a, b) => compare(a.name, b.name))
}

async function readSkills(root: string, problems: string[]): Promise<TeamSkill[]> {
  const skills: TeamSkill[] = []
  const entries = await entriesOf(path.join(root, 'skills'))
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const directory = path.join(root, 'skills', entry.name)
    const files = new Map<string, Buffer>()
    await collect(directory, '', files)
    const skill = files.get('SKILL.md')
    if (skill === undefined) {
      problems.push(`skills/${entry.name}/SKILL.md：每个 skill 目录里要有 SKILL.md`)
      continue
    }
    const { data } = parseFrontmatter(skill.toString('utf8'))
    for (const field of ['name', 'description']) {
      const value = data[field]
      if (typeof value !== 'string' || value === '') {
        problems.push(`skills/${entry.name}/SKILL.md：在 frontmatter 里写上 ${field}`)
      }
    }
    skills.push({ name: entry.name, files })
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

async function readMcp(root: string, problems: string[]): Promise<McpServer[]> {
  let text: string
  try {
    text = await readFile(path.join(root, 'mcp/mcp.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    problems.push(`mcp/mcp.json：不是合法的 JSON（${(error as Error).message}）`)
    return []
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.servers)) {
    problems.push('mcp/mcp.json：写成 { "servers": [ … ] }')
    return []
  }
  const servers: McpServer[] = []
  const seen = new Set<string>()
  for (const [index, item] of parsed.servers.entries()) {
    const where = `mcp/mcp.json 的 servers[${String(index)}]`
    const server = toServer(item, where, problems)
    if (server === undefined) continue
    if (seen.has(server.name)) {
      problems.push(`${where}：名字 ${server.name} 重复了，改成不同的名字`)
      continue
    }
    seen.add(server.name)
    servers.push(server)
  }
  return servers
}

const TRANSPORTS = new Set(['stdio', 'http', 'sse'])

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
      TRANSPORTS.has(String(transport)) ? undefined : 'transport 写 stdio、http 或 sse',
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

function toServer(item: unknown, where: string, problems: string[]): McpServer | undefined {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
