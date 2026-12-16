/**
 * 同步的核心，分三步，前两步不写任何文件（status 和 --dry-run 只走到第二步）：
 *
 * 1. desiredFor：团队仓库的内容 × 选中的工具 → 每个文件应该是什么（规则和 skill 的副本、MCP 条目、AGENTS.md 里的区域）
 * 2. createPlan：和磁盘上的现状、账本比较，得出每一处的结果和要写的文件
 * 3. applyPlan：写文件、删文件，清掉删空了的目录
 *
 * 归属照 teamai 的 delivered-copies.ts：账本记下 ruleo 最后写进去的内容的哈希。
 * 磁盘上的和记下的一样才能覆盖或删除；你改过的保留，不是 ruleo 写的同名文件跳过（--force 才动它们）。
 * 账本里没有的就不是 ruleo 写的，内容恰好和团队的一样也是：报成 current，但不记账。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { rm, stat, mkdir, rmdir, chmod, readdir, readFile, realpath } from 'node:fs/promises'

import type { McpServer } from './mcp.ts'
import type { TeamContent } from './team.ts'
import type { TeamHook, TeamFile } from './hooks.ts'
import type { HookEntry, HookMerge } from './hook-file.ts'
import type { ToolId, McpFormat, RuleFormat } from './tools.ts'
import type { AiState, OtherScope, ScopeLocation } from './state.ts'

import { TOOLS } from './tools.ts'
import { editBlock } from './blocks.ts'
import { hookToolOf } from './ledger.ts'
import { hookDirectory } from './hooks.ts'
import { kindOf, writeFileSafely } from './files.ts'
import { UsageError, compareStrings } from '../../index.ts'
import { mergeHooks, isEmptyHookFile } from './hook-file.ts'
import { renderRule, rulesBlock, RULES_BLOCK_END, RULES_BLOCK_START } from './rules.ts'
import {
  mergeJson,
  mergeToml,
  renderCodex,
  renderEntry,
  McpParseError,
  isEmptyMcpJson,
} from './mcp.ts'

export type ChangeAction =
  | 'add'
  | 'current'
  | 'deferred'
  | 'keep'
  | 'malformed'
  | 'remove'
  | 'skip'
  | 'unapproved'
  | 'unreadable'
  | 'update'

export type ChangeKind = 'file' | 'hook' | 'mcp' | 'rules-block'

export interface Change {
  action: ChangeAction
  kind: ChangeKind
  /** 绝对路径 */
  file: string
  /** MCP 条目、hook 的名字 */
  name?: string
  /** 哪些工具读它；从账本里清掉的文件不知道 */
  tools: ToolId[]
  /** keep 时：团队仓库里已经没有它了 */
  orphaned?: boolean
  /** unreadable 时读不出来的原因；skip 时要写的位置被什么占着（同名的文件不是 ruleo 写的时没有） */
  reason?: string
  /** unapproved 时：在用的还是同意过的旧版本 */
  isOutdated?: boolean
}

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

interface DesiredMcp {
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

export interface Desired {
  /** 绝对路径 → 内容：规则和 skill 的每个文件 */
  copies: Map<string, DesiredCopy>
  /** MCP 配置文件的绝对路径 → 要写进去的服务 */
  mcp: Map<string, DesiredMcp>
  /** 有规则区域的文件 → 区域全文（没有规则时 undefined，区域要删掉） */
  blocks: Map<string, { block: string | undefined; tools: ToolId[] }>
  /** hook 配置文件的绝对路径 → 要写进去的 hook */
  hooks: Map<string, DesiredHooks>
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

/** 删文件以后往上清空目录时不越过的目录：落点、各工具的家目录和资源目录 */
export function keptDirectories(location: ScopeLocation): Set<string> {
  const kept = new Set([location.base])
  const add = (relative: string) => {
    for (
      let current = relative;
      current !== '.' && current !== '';
      current = path.dirname(current)
    ) {
      kept.add(path.join(location.base, current))
    }
  }
  for (const descriptor of Object.values(TOOLS)) {
    if (location.scope === 'user') add(descriptor.home)
    const rules = descriptor.rules[location.scope]
    if (rules !== undefined)
      add(rules.channel === 'directory' ? rules.directory : path.dirname(rules.file))
    const skills = descriptor.skills[location.scope]
    if (skills !== undefined) add(skills)
    const mcp = descriptor.mcp[location.scope]
    if (mcp !== undefined) add(path.dirname(mcp.file))
    add(path.dirname(descriptor.hooks[location.scope].file))
  }
  return kept
}

export interface Plan {
  changes: Change[]
  /** 别的 worktree 还在用、这次没有删的 hook */
  sharedHooks: { file: string; name: string }[]
  /** 绝对路径 → 新内容；undefined 表示删掉 */
  writes: Map<string, Buffer | undefined>
  /** 算计划时看到的内容（哈希，没有文件时 undefined）：动手之前再看一眼，中间被别的程序改过就不写 */
  seen: Map<string, string | undefined>
  /** writes 里写完要能直接执行的 */
  executables: Set<string>
  /** 执行完以后的账本（rev 由调用方填） */
  state: AiState
}

export interface PlanInput {
  desired: Desired
  state: AiState
  /** 账本里这次不动的部分：里面的文件还有别的工具在用 */
  rest?: AiState
  /** 别的范围和 worktree 的账本：主检出里的 hook 配置是共用的 */
  others: Pick<OtherScope, 'isGone' | 'state'>[]
  /** --force：你改过的、不是 ruleo 写的也覆盖和删除 */
  isForced: boolean
}

/** 三类内容共用的：输入、要往里填的计划、ruleo 新建过的文件 */
interface Planning extends PlanInput {
  plan: Plan
  created: Set<string>
}

const MISSING = new Set(['ENOENT', 'ENOTDIR', 'EISDIR'])

export async function readMaybe(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file)
  } catch (error) {
    if (MISSING.has((error as NodeJS.ErrnoException).code ?? '')) return undefined
    throw error
  }
}

/** 读现在的内容，记下看到的是什么 */
async function look({ seen }: Plan, file: string): Promise<Buffer | undefined> {
  const content = await readMaybe(file)
  seen.set(file, content && sha(content))
  return content
}

/** 读配置文件；位置被目录占着、上级不是目录时算读不出来 */
async function readText(plan: Plan, file: string): Promise<string | undefined> {
  const content = await look(plan, file)
  if (content === undefined) {
    const obstacle = await obstacleOf(plan, file)
    if (obstacle !== undefined) throw new McpParseError(obstacle)
  }
  return content?.toString('utf8')
}

/** 要写的位置被什么占着；能写时 undefined。团队以前发的、这次会先删掉的不算 */
async function obstacleOf(plan: Plan, file: string): Promise<string | undefined> {
  const isRemoved = (item: string) => plan.writes.has(item) && plan.writes.get(item) === undefined
  if ((await kindOf(file)) === 'directory') {
    const entries = await readdir(file, { recursive: true, withFileTypes: true })
    const files = entries.filter((entry) => !entry.isDirectory())
    const isEmptied =
      files.length > 0 &&
      files.every(({ parentPath, name }) => isRemoved(path.join(parentPath, name)))
    return isEmptied ? undefined : '这里是一个目录'
  }
  for (let parent = path.dirname(file); ; parent = path.dirname(parent)) {
    const kind = await kindOf(parent)
    if (kind === 'directory' || parent === path.dirname(parent)) return undefined
    if (kind !== undefined) return isRemoved(parent) ? undefined : `${parent} 不是目录`
  }
}

/** 内容一样、只差可执行权限（以前同步时没有带上）。只加不去：你自己加的权限留着 */
async function isMissingMode(file: string, isExecutable: boolean): Promise<boolean> {
  if (!isExecutable) return false
  const { mode } = await stat(file)
  return (mode & 0o111) === 0
}

export function sha(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

export async function createPlan(input: PlanInput): Promise<Plan> {
  const plan: Plan = {
    changes: [],
    sharedHooks: [],
    writes: new Map(),
    seen: new Map(),
    executables: new Set(),
    state: { files: {}, mcp: {}, hooks: {}, blocks: [], created: [] },
  }
  const planning: Planning = { ...input, plan, created: new Set(input.state.created) }
  await planCopies(planning)
  await planMcp(planning)
  await planHooks(planning)
  await planBlocks(planning)
  // ruleo 的内容都撤走了、文件还在，说明里面有你写的：以后归你，不再记着
  const { mcp, hooks, blocks } = plan.state
  plan.state.created = [...planning.created]
    .filter((file) => mcp[file] !== undefined || hooks[file] !== undefined || blocks.includes(file))
    .toSorted(compareStrings)
  return plan
}

/** 写一个整文件：内容删光了、文件又是 ruleo 新建的就删掉 */
function writeWhole({ plan, created }: Planning, file: string, text: string, isEmpty: boolean) {
  if (isEmpty && created.has(file)) {
    plan.writes.set(file, undefined)
    created.delete(file)
  } else {
    plan.writes.set(file, Buffer.from(text))
  }
}

interface CopyHashes {
  next: string
  disk: string | undefined
  recorded: string | undefined
  /** 只改了文件名的大小写 */
  isRenamed: boolean
}

function decideCopy(
  { next, disk, recorded, isRenamed }: CopyHashes,
  isForced: boolean,
): 'add' | 'current' | 'keep' | 'skip' | 'update' {
  if (disk === undefined) return 'add'
  const isOurs = isForced || disk === recorded
  // 旧名字的会被删掉，内容一样也要重新写：先删后写，文件名的大小写跟着换过来
  if (isRenamed && isOurs) return 'update'
  if (disk === next) return 'current'
  if (isOurs) return 'update'
  return recorded === undefined ? 'skip' : 'keep'
}

/** 这个文件在账本里记成什么；undefined 是不记 */
function ledgerHash(
  action: ChangeAction,
  { next, recorded, isForced }: { next: string; recorded: string | undefined; isForced: boolean },
): string | undefined {
  // 你改过的：还记着 ruleo 上次写的，下次照样认得出是你改过
  if (action === 'keep' || action === 'skip') return recorded
  // 恰好一样、但账本里没有的不是 ruleo 写的：不记（--force 才认领）
  if (action === 'current' && recorded === undefined && !isForced) return undefined
  return next
}

async function planCopies(planning: Planning) {
  const { plan, desired, state, isForced } = planning
  const files = plan.state.files
  // 团队不再发的文件，键是小写的：Style.md 改名成 style.md 时，在 macOS、Windows 上新旧是同一个文件
  const retired = new Map(
    Object.keys(state.files)
      .filter((file) => !desired.copies.has(file))
      .map((file) => [file.toLowerCase(), file]),
  )
  const handled = new Set<string>()
  for (const [file, { content, isExecutable, tools }] of desired.copies) {
    const disk = await look(plan, file)
    const next = sha(content)
    const previous = disk === undefined ? undefined : retired.get(file.toLowerCase())
    const recorded = state.files[file] ?? (previous && state.files[previous])
    const decided = decideCopy(
      { next, disk: disk && sha(disk), recorded, isRenamed: previous !== undefined },
      isForced,
    )
    const isOurs = isForced || recorded !== undefined
    const isModeMissing =
      decided === 'current' && isOurs && (await isMissingMode(file, isExecutable))
    const action = isModeMissing ? 'update' : decided
    if (action === 'add' || action === 'update') {
      plan.writes.set(file, content)
      if (isExecutable) plan.executables.add(file)
    }
    if (action === 'keep' && previous !== undefined) handled.add(previous)
    const owned = ledgerHash(action, { next, recorded, isForced })
    if (owned !== undefined) files[file] = owned
    plan.changes.push({ action, kind: 'file', file, tools: [...tools] })
  }
  await planRetired(planning, handled)
  await skipBlocked(plan)
}

/** 要新增、但位置被占着的：不写，别的照常。软链接指到还没有的文件也算占着：顺着写会写到别处去 */
async function skipBlocked(plan: Plan) {
  for (const change of plan.changes) {
    if (change.action !== 'add') continue
    const { file } = change
    const isLink = (await kindOf(file)) === 'link'
    const obstacle = isLink ? '这里是一个指不到地方的软链接' : await obstacleOf(plan, file)
    if (obstacle === undefined) continue
    change.action = 'skip'
    change.reason = obstacle
    plan.writes.delete(file)
    plan.executables.delete(file)
    delete plan.state.files[file]
  }
}

/** 文件实际在哪：所在目录的软链接解析掉 */
async function realLocation(file: string): Promise<string> {
  try {
    return path.join(await realpath(path.dirname(file)), path.basename(file))
  } catch {
    return file
  }
}

/** 团队不再发的：没改过的删掉，改过的留给你 */
async function planRetired(
  { plan, desired, state, rest, isForced }: Planning,
  handled: Set<string>,
) {
  const used = new Map<string, string>()
  for (const file of [...desired.copies.keys(), ...Object.keys(rest?.files ?? {})]) {
    used.set(await realLocation(file), file)
  }
  for (const [file, recorded] of Object.entries(state.files)) {
    if (desired.copies.has(file) || handled.has(file)) continue
    // 目录是软链接（`.claude/skills` 链到 `.agents/skills`）：另一个路径还要用它，只是不再记这个路径。
    // 只差大小写的是改名，照常先删后写
    const other = used.get(await realLocation(file))
    if (other !== undefined && other.toLowerCase() !== file.toLowerCase()) continue
    const disk = await look(plan, file)
    if (disk === undefined) continue
    if (isForced || sha(disk) === recorded) {
      plan.changes.push({ action: 'remove', kind: 'file', file, tools: [] })
      plan.writes.set(file, undefined)
    } else {
      // 团队删了、你又改过：留给你，账本里不再记它
      plan.changes.push({ action: 'keep', kind: 'file', file, tools: [], orphaned: true })
    }
  }
}

function mergeMcp(
  file: string,
  text: string | undefined,
  target: DesiredMcp | undefined,
  input: { ledger: Record<string, string>; held: Set<string>; isForced: boolean },
) {
  const servers = target?.servers ?? []
  if (file.endsWith('.toml')) {
    const desired = new Map(servers.map((server) => [server.name, renderCodex(server)]))
    return mergeToml(text, { ...input, desired })
  }
  const format = target === undefined || target.format === 'codex' ? 'claude' : target.format
  const desired = new Map(servers.map((server) => [server.name, renderEntry(format, server)]))
  return mergeJson(text, { ...input, desired })
}

async function planMcp(planning: Planning) {
  const { plan, desired, state, isForced, created } = planning
  const files = [...new Set([...desired.mcp.keys(), ...Object.keys(state.mcp)])].toSorted(
    compareStrings,
  )
  for (const file of files) {
    const target = desired.mcp.get(file)
    const tools = target === undefined ? [] : [target.tool]
    const ledger = state.mcp[file] ?? {}
    let text: string | undefined
    let merged
    try {
      text = await readText(plan, file)
      merged = mergeMcp(file, text, target, { ledger, held: desired.heldServers, isForced })
    } catch (error) {
      if (!(error instanceof McpParseError)) throw error
      plan.changes.push({ action: 'unreadable', kind: 'mcp', file, tools, reason: error.message })
      if (Object.keys(ledger).length > 0) plan.state.mcp[file] = ledger
      continue
    }
    for (const { name, action } of merged.changes) {
      const isOrphaned = action === 'keep' && merged.ledger[name] === undefined
      plan.changes.push({
        action,
        kind: 'mcp',
        file,
        name,
        tools,
        ...(isOrphaned && { orphaned: true }),
      })
    }
    if (Object.keys(merged.ledger).length > 0) plan.state.mcp[file] = merged.ledger
    if (merged.text === undefined || merged.text === text) continue
    if (text === undefined) created.add(file)
    const isEmpty = file.endsWith('.toml') ? merged.text.trim() === '' : isEmptyMcpJson(merged.text)
    writeWhole(planning, file, merged.text, isEmpty)
  }
}

async function planHooks(planning: Planning) {
  const { desired, state } = planning
  const files = [...new Set([...desired.hooks.keys(), ...Object.keys(state.hooks)])]
  for (const file of files.toSorted(compareStrings)) {
    const tool =
      desired.hooks.get(file)?.tool ?? hookToolOf('workspace', file) ?? hookToolOf('user', file)
    if (tool !== undefined) await planHookFile(planning, file, tool)
  }
}

async function planHookFile(planning: Planning, file: string, tool: ToolId) {
  const { plan, desired, state, others, isForced, created } = planning
  const target = desired.hooks.get(file)
  const ledger = state.hooks[file] ?? {}
  const sharing = others.filter(({ state: { hooks } }) => hooks[file] !== undefined)
  // 文件是别的 worktree 新建的也算 ruleo 新建的：最后一个离开的负责删掉
  if (sharing.some((other) => other.state.created.includes(file))) created.add(file)
  let text: string | undefined
  let merged: HookMerge
  try {
    text = await readText(plan, file)
    merged = mergeHooks(text, {
      format: TOOLS[tool].hooks.format,
      entries: target?.entries ?? new Map<string, HookEntry>(),
      held: target?.held ?? new Set(),
      ledger,
      others: sharing.map((other) => ({
        records: other.state.hooks[file] ?? {},
        isGone: other.isGone,
      })),
      isForced,
    })
  } catch (error) {
    if (!(error instanceof McpParseError)) throw error
    const reason = error.message
    plan.changes.push({ action: 'unreadable', kind: 'hook', file, tools: [tool], reason })
    if (Object.keys(ledger).length > 0) plan.state.hooks[file] = ledger
    return
  }
  plan.changes.push(...hookChanges(merged, file, tool))
  for (const name of merged.shared) plan.sharedHooks.push({ file, name })
  if (Object.keys(merged.ledger).length > 0) plan.state.hooks[file] = merged.ledger
  if (merged.text === undefined || merged.text === text) return
  if (text === undefined) created.add(file)
  writeWhole(planning, file, merged.text, isEmptyHookFile(merged.text))
}

function hookChanges({ changes, ledger }: HookMerge, file: string, tool: ToolId): Change[] {
  return changes.map(({ name, action }) => {
    const version = ledger[name]?.version
    return {
      action: action === 'current' && isBroken(name, version) ? 'update' : action,
      kind: 'hook',
      file,
      name,
      tools: [tool],
      ...(action === 'keep' && version === undefined && { orphaned: true }),
      ...(action === 'unapproved' && version !== undefined && { isOutdated: true }),
    }
  })
}

/** 配置是对的、脚本目录被删了：要重新放好 */
function isBroken(name: string, version: string | undefined): boolean {
  // 自动同步的那一条没有脚本目录
  return version !== undefined && version !== '' && !existsSync(hookDirectory(name, version))
}

async function planBlocks(planning: Planning) {
  const { plan, desired, state, created } = planning
  const markers = { start: RULES_BLOCK_START, end: RULES_BLOCK_END }
  const files = [...new Set([...desired.blocks.keys(), ...state.blocks])].toSorted(compareStrings)
  for (const file of files) {
    const target = desired.blocks.get(file)
    const block = target?.block
    const tools = target?.tools ?? []
    let text: string | undefined
    try {
      text = await readText(plan, file)
    } catch (error) {
      if (!(error instanceof McpParseError)) throw error
      const reason = error.message
      plan.changes.push({ action: 'unreadable', kind: 'rules-block', file, tools, reason })
      if (state.blocks.includes(file)) plan.state.blocks.push(file)
      continue
    }
    const edit = editBlock(text, block, markers)
    if (edit.kind === 'malformed') {
      plan.changes.push({ action: 'malformed', kind: 'rules-block', file, tools })
      // ruleo 没写过的不记：标记不是它的
      if (state.blocks.includes(file)) plan.state.blocks.push(file)
      continue
    }
    if (block !== undefined) plan.state.blocks.push(file)
    if (edit.text === (text ?? '')) {
      if (block !== undefined)
        plan.changes.push({ action: 'current', kind: 'rules-block', file, tools })
      continue
    }
    const hasOldBlock = text?.includes(RULES_BLOCK_START) === true
    const action: ChangeAction = block === undefined ? 'remove' : hasOldBlock ? 'update' : 'add'
    plan.changes.push({ action, kind: 'rules-block', file, tools })
    if (text === undefined) created.add(file)
    writeWhole(planning, file, edit.text, edit.text.trim() === '')
  }
}

/**
 * 动手写文件之前先记的账：已有的照旧，加上这次要新增的。写到一半出错时，已经写下去的还认得是 ruleo 的；
 * 还没写的照旧按原来的哈希判断
 */
export function pendingState(before: AiState, after: AiState): AiState {
  const mcpFiles = Object.keys({ ...after.mcp, ...before.mcp })
  const hookFiles = Object.keys({ ...after.hooks, ...before.hooks })
  return {
    rev: before.rev,
    files: { ...after.files, ...before.files },
    mcp: Object.fromEntries(
      mcpFiles.map((file) => [file, { ...after.mcp[file], ...before.mcp[file] }]),
    ),
    hooks: Object.fromEntries(
      hookFiles.map((file) => [file, { ...after.hooks[file], ...before.hooks[file] }]),
    ),
    blocks: [...new Set([...before.blocks, ...after.blocks])],
    created: [...new Set([...before.created, ...after.created])],
  }
}

/** 有没处理完的文件：读不出来，或标记坏了。uninstall 时要留着账本，等修好了再来一次 */
export function hasUnresolved({ state }: Plan): boolean {
  return [state.mcp, state.hooks, state.blocks].some((part) => Object.keys(part).length > 0)
}

export async function applyPlan(plan: Plan, kept: Set<string>): Promise<void> {
  // 动手之前一次查完：两个路径可能是同一个文件（目录是软链接），写了一个再查另一个会以为是别人改的
  for (const file of plan.writes.keys()) await requireUnchanged(plan, file)
  // 先删后写：只改了大小写的文件名，新旧是同一个文件
  for (const [file, content] of plan.writes) {
    if (content !== undefined) continue
    await rm(file, { force: true })
    await pruneEmpty(path.dirname(file), kept)
  }
  for (const [file, content] of plan.writes) {
    if (content === undefined) continue
    await mkdir(path.dirname(file), { recursive: true })
    await writeFileSafely(file, content)
    if (plan.executables.has(file)) await makeExecutable(file)
  }
}

/** 算好计划以后又被改过的不动：`~/.claude.json` 这样的文件工具自己随时在写，照旧的内容写回去会丢掉它刚写的 */
async function requireUnchanged({ seen }: Plan, file: string): Promise<void> {
  const disk = await readMaybe(file)
  if (disk === undefined || sha(disk) === seen.get(file)) return
  throw new UsageError(`重新运行一次：${file} 刚被别的程序改过，这次没有动它。`, {
    code: 'AI_FILE_CHANGED',
  })
}

/** 和 git 检出时一样：能读的人就能执行 */
async function makeExecutable(file: string): Promise<void> {
  const { mode } = await stat(file)
  await chmod(file, mode | ((mode & 0o444) >> 2))
}

/** 从 directory 往上删空目录，碰到不空的或要留着的就停 */
async function pruneEmpty(directory: string, kept: Set<string>): Promise<void> {
  for (let current = directory; !kept.has(current); current = path.dirname(current)) {
    if (path.dirname(current) === current) return
    try {
      await rmdir(current)
    } catch {
      return
    }
  }
}

/** 文件在不在落点里面（exclude 只能写项目里的路径） */
export function relativeInside(base: string, file: string): string | undefined {
  const relative = path.relative(base, file)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return undefined
  return relative.split(path.sep).join('/')
}
