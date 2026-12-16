/**
 * 同步的第一步：团队仓库的内容 × 选中的工具 → 每个文件应该是什么（规则和 skill 的副本、MCP 条目、AGENTS.md 里的区域）。
 * 要看同意过没有的另外处理：hook 由 hook-targets.ts 填进来，会自动执行、还没同意的 skill 由 skill-targets.ts 拿掉。
 * 接下来由 plan.ts 和磁盘比较，write-plan.ts 写入。
 */

import path from 'node:path'

import type { McpServer } from './mcp.ts'
import type { TeamContent } from './team.ts'
import type { HookEntry } from './hook-file.ts'
import type { ScopeLocation } from './state.ts'
import type { TeamHook, TeamFile } from './hooks.ts'
import type { ToolId, McpFormat, RuleFormat } from './tools.ts'

import { TOOLS } from './tools.ts'
import { renderRule, rulesBlock } from './rules.ts'

/** 一个副本是从团队仓库的哪个文件来的：推回团队时反着找 */
interface CopySource {
  /** 在团队仓库里的位置 */
  origin: string
  /** 规则转换成了哪种格式；skill 的文件是原样复制的，没有 */
  format?: RuleFormat
}

export interface DesiredCopy {
  content: Buffer
  /** 团队那份能直接执行：副本也要能 */
  isExecutable: boolean
  tools: Set<ToolId>
  source: CopySource
}

export interface DesiredMcp {
  format: McpFormat
  tool: ToolId
  servers: McpServer[]
}

interface DesiredHooks {
  tool: ToolId
  entries: Map<string, HookEntry>
  /** 还没同意的：文件里有旧版本就留着，没有就不写 */
  held: Set<string>
}

/** 一个位置上的 skill 有会自动执行的内容、还没同意：不写，已经同步的旧版本留着不动 */
export interface HeldSkill {
  name: string
  /** 它在工具里的目录（绝对路径） */
  directory: string
  tools: ToolId[]
  /** 账本里记着的、旧版本的文件；从没同步过时是空的 */
  recorded: string[]
}

export interface Desired {
  /** 绝对路径 → 内容：规则和 skill 的每个文件 */
  copies: Map<string, DesiredCopy>
  /** MCP 配置文件的绝对路径 → 要写进去的服务 */
  mcp: Map<string, DesiredMcp>
  /** 有规则区域的文件 → 区域全文（没有规则时 undefined，区域要删掉） */
  blocks: Map<string, { block: string | undefined; tools: ToolId[] }>
  /** hook 配置文件的绝对路径 → 要写进去的 hook */
  hooks: Map<string, DesiredHooks>
  /** 这次不写的 skill：上面的 copies 里没有它们的文件 */
  heldSkills: HeldSkill[]
  /** 上面用到的 hook：要先放好脚本 */
  scripts: TeamHook[]
  /** 这次不写的 MCP 服务（名字）：自动同步不写新增的、改过的本地命令，等使用者自己 pull */
  heldServers: Set<string>
  /** 团队要发、但工具不支持它的传输方式，没写进去的服务 */
  unsupported: { tool: ToolId; server: McpServer }[]
}

export function emptyDesired(): Desired {
  return {
    copies: new Map(),
    mcp: new Map(),
    blocks: new Map(),
    hooks: new Map(),
    heldSkills: [],
    scripts: [],
    heldServers: new Set(),
    unsupported: [],
  }
}

export function desiredFor(team: TeamContent, tools: ToolId[], location: ScopeLocation): Desired {
  const desired = emptyDesired()
  const at = (relative: string) => path.join(location.base, relative)
  const addCopy = (
    file: string,
    { content, isExecutable }: TeamFile,
    tool: ToolId,
    source: CopySource,
  ) => {
    const existing = desired.copies.get(file)
    if (existing === undefined)
      desired.copies.set(file, { content, isExecutable, tools: new Set([tool]), source })
    else existing.tools.add(tool)
  }
  for (const tool of tools) {
    const descriptor = TOOLS[tool]
    const rules = descriptor.rules[location.scope]
    if (rules?.channel === 'directory') {
      for (const rule of team.rules) {
        const { fileName, content } = renderRule(rules.format, rule)
        const source = { origin: rule.origin, format: rules.format }
        const file = { content: Buffer.from(content), isExecutable: false }
        addCopy(path.join(at(rules.directory), fileName), file, tool, source)
      }
    } else if (rules?.channel === 'agents-md') {
      desired.blocks.set(at(rules.file), { block: rulesBlock(team.rules), tools: [tool] })
    }
    const skills = descriptor.skills[location.scope]
    if (skills !== undefined) {
      for (const skill of team.skills) {
        for (const [relative, copied] of skill.files) {
          const file = path.join(at(skills), skill.name, ...relative.split('/'))
          addCopy(file, copied, tool, { origin: `${skill.origin}/${relative}` })
        }
      }
    }
    const mcp = descriptor.mcp[location.scope]
    if (mcp === undefined) continue
    const servers: McpServer[] = []
    for (const server of team.mcp) {
      if (server.tools?.includes(tool) === false) continue
      if (descriptor.unsupportedTransports?.includes(server.transport) === true) {
        desired.unsupported.push({ tool, server })
      } else {
        servers.push(server)
      }
    }
    desired.mcp.set(at(mcp.file), { format: mcp.format, tool, servers })
  }
  return desired
}
