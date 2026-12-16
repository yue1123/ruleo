/**
 * 同步的第二步：期望（desired.ts）和磁盘上的现状、账本比较，得出每一处的结果和要写的文件。
 * 不写任何文件：status 和 --dry-run 只走到这里，真的写由 write-plan.ts 做。
 *
 * 归属照 teamai 的 delivered-copies.ts：账本记下 ruleo 最后写进去的内容的哈希。
 * 磁盘上的和记下的一样才能覆盖或删除；你改过的保留，不是 ruleo 写的同名文件跳过（--force 才动它们）。
 * 账本里没有的就不是 ruleo 写的，内容恰好和团队的一样也是：报成 current，但不记账。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { readdir, realpath } from 'node:fs/promises'

import type { ToolId } from './tools.ts'
import type { AiState, OtherScope } from './state.ts'
import type { Desired, DesiredMcp } from './desired.ts'
import type { HookEntry, HookMerge } from './hook-file.ts'

import { TOOLS } from './tools.ts'
import { editBlock } from './blocks.ts'
import { hookToolOf } from './ledger.ts'
import { hookDirectory } from './hooks.ts'
import { UnreadableError } from './jsonc.ts'
import { compareStrings } from '../../index.ts'
import { renderCodex, renderEntry } from './mcp.ts'
import { mergeHooks, isEmptyHookFile } from './hook-file.ts'
import { RULES_BLOCK_END, RULES_BLOCK_START } from './rules.ts'
import { sha, kindOf, readMaybe, isExecutable } from './files.ts'
import { mergeJson, mergeToml, isEmptyMcpJson } from './mcp-file.ts'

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

export type ChangeKind = 'file' | 'hook' | 'mcp' | 'rules-block' | 'skill'

export interface Change {
  action: ChangeAction
  kind: ChangeKind
  /** 绝对路径；skill 是它的目录 */
  file: string
  /** MCP 条目、hook、skill 的名字 */
  name?: string
  /** 哪些工具读它；从账本里清掉的文件不知道 */
  tools: ToolId[]
  /** keep 时：团队仓库里已经没有它了 */
  orphaned?: boolean
  /** unreadable 时读不出来的原因；skip 时要写的位置被什么占着（同名的文件不是 ruleo 写的时没有） */
  reason?: string
  /** unapproved 时：在用的还是旧版本 */
  isOutdated?: boolean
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
    if (obstacle !== undefined) throw new UnreadableError(obstacle)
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

/**
 * 读一个几方共用的文件（工具的配置、AGENTS.md），算出改后是什么。读不出来（格式坏了、位置被占着）时记成 unreadable、
 * 返回 undefined：不改它，账本由调用方原样留着
 */
async function readAndEdit<Value>(
  plan: Plan,
  change: Omit<Change, 'action'>,
  edit: (text: string | undefined) => Value,
): Promise<{ text: string | undefined; edited: Value } | undefined> {
  try {
    const text = await readText(plan, change.file)
    return { text, edited: edit(text) }
  } catch (error) {
    if (!(error instanceof UnreadableError)) throw error
    plan.changes.push({ ...change, action: 'unreadable', reason: error.message })
    return undefined
  }
}

interface Rewrite {
  before: string | undefined
  after: string | undefined
  /** 改完以后还有没有内容 */
  isEmpty: (text: string) => boolean
}

/** 写一个整文件，没变就不写；内容删光了、文件又是 ruleo 新建的就删掉 */
function rewrite({ plan, created }: Planning, file: string, { before, after, isEmpty }: Rewrite) {
  if (after === undefined || after === before) return
  if (before === undefined) created.add(file)
  if (isEmpty(after) && created.has(file)) {
    plan.writes.set(file, undefined)
    created.delete(file)
  } else {
    plan.writes.set(file, Buffer.from(after))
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
  const handled = new Set(planHeldSkills(planning))
  // 团队不再发的文件，键是小写的：Style.md 改名成 style.md 时，在 macOS、Windows 上新旧是同一个文件
  const retired = new Map(
    Object.keys(state.files)
      .filter((file) => !desired.copies.has(file) && !handled.has(file))
      .map((file) => [file.toLowerCase(), file]),
  )
  for (const [file, { content, isExecutable: shouldExecute, tools }] of desired.copies) {
    const disk = await look(plan, file)
    const next = sha(content)
    const previous = disk === undefined ? undefined : retired.get(file.toLowerCase())
    const recorded = state.files[file] ?? (previous && state.files[previous])
    const decided = decideCopy(
      { next, disk: disk && sha(disk), recorded, isRenamed: previous !== undefined },
      isForced,
    )
    const isOurs = isForced || recorded !== undefined
    // 内容一样、只差可执行权限（以前同步时没有带上）。只加不去：你自己加的权限留着
    const isModeMissing =
      decided === 'current' && isOurs && shouldExecute && !(await isExecutable(file))
    const action = isModeMissing ? 'update' : decided
    if (action === 'add' || action === 'update') {
      plan.writes.set(file, content)
      if (shouldExecute) plan.executables.add(file)
    }
    if (action === 'keep' && previous !== undefined) handled.add(previous)
    const owned = ledgerHash(action, { next, recorded, isForced })
    if (owned !== undefined) files[file] = owned
    plan.changes.push({ action, kind: 'file', file, tools: [...tools] })
  }
  await planRetired(planning, handled)
  await skipBlocked(plan)
}

/** 还没同意的 skill：只报出来。返回旧版本的文件，它们原样留着、照旧记在账本里 */
function planHeldSkills({ plan, desired, state }: Planning): string[] {
  for (const { name, directory, tools, recorded } of desired.heldSkills) {
    const isOutdated = recorded.length > 0
    plan.changes.push({
      action: 'unapproved',
      kind: 'skill',
      file: directory,
      name,
      tools,
      ...(isOutdated && { isOutdated }),
    })
    for (const file of recorded) {
      const hash = state.files[file]
      if (hash !== undefined) plan.state.files[file] = hash
    }
  }
  return desired.heldSkills.flatMap(({ recorded }) => recorded)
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

/** 团队不再发的：没改过的删掉，改过的留给你。handled 里的已经处理过、要留着 */
async function planRetired(
  { plan, desired, state, rest, isForced }: Planning,
  handled: Set<string>,
) {
  const used = new Map<string, string>()
  for (const file of [...desired.copies.keys(), ...handled, ...Object.keys(rest?.files ?? {})]) {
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
  const { plan, desired, state, isForced } = planning
  const files = [...new Set([...desired.mcp.keys(), ...Object.keys(state.mcp)])].toSorted(
    compareStrings,
  )
  for (const file of files) {
    const target = desired.mcp.get(file)
    const tools = target === undefined ? [] : [target.tool]
    const recorded = state.mcp[file] ?? {}
    const result = await readAndEdit(plan, { kind: 'mcp', file, tools }, (text) =>
      mergeMcp(file, text, target, { ledger: recorded, held: desired.heldServers, isForced }),
    )
    const ledger = result?.edited.ledger ?? recorded
    if (Object.keys(ledger).length > 0) plan.state.mcp[file] = ledger
    if (result === undefined) continue
    for (const { name, action } of result.edited.changes) {
      const isOrphaned = action === 'keep' && ledger[name] === undefined
      plan.changes.push({
        action,
        kind: 'mcp',
        file,
        name,
        tools,
        ...(isOrphaned && { orphaned: true }),
      })
    }
    rewrite(planning, file, {
      before: result.text,
      after: result.edited.text,
      isEmpty: (text) => (file.endsWith('.toml') ? text.trim() === '' : isEmptyMcpJson(text)),
    })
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
  const recorded = state.hooks[file] ?? {}
  const sharing = others.filter(({ state: { hooks } }) => hooks[file] !== undefined)
  // 文件是别的 worktree 新建的也算 ruleo 新建的：最后一个离开的负责删掉
  if (sharing.some((other) => other.state.created.includes(file))) created.add(file)
  const result = await readAndEdit(plan, { kind: 'hook', file, tools: [tool] }, (text) =>
    mergeHooks(text, {
      format: TOOLS[tool].hooks.format,
      entries: target?.entries ?? new Map<string, HookEntry>(),
      held: target?.held ?? new Set(),
      ledger: recorded,
      others: sharing.map((other) => ({
        records: other.state.hooks[file] ?? {},
        isGone: other.isGone,
      })),
      isForced,
    }),
  )
  const ledger = result?.edited.ledger ?? recorded
  if (Object.keys(ledger).length > 0) plan.state.hooks[file] = ledger
  if (result === undefined) return
  plan.changes.push(...hookChanges(result.edited, file, tool))
  for (const name of result.edited.shared) plan.sharedHooks.push({ file, name })
  rewrite(planning, file, {
    before: result.text,
    after: result.edited.text,
    isEmpty: isEmptyHookFile,
  })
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
  const { plan, desired, state } = planning
  const markers = { start: RULES_BLOCK_START, end: RULES_BLOCK_END }
  const files = [...new Set([...desired.blocks.keys(), ...state.blocks])].toSorted(compareStrings)
  for (const file of files) {
    const { block, tools = [] } = desired.blocks.get(file) ?? {}
    const change = { kind: 'rules-block', file, tools } as const
    const result = await readAndEdit(plan, change, (text) => editBlock(text, block, markers))
    if (result === undefined || result.edited.kind === 'malformed') {
      if (result !== undefined) plan.changes.push({ ...change, action: 'malformed' })
      // 没改成的照旧记着。ruleo 没写过的不记：标记不是它的
      if (state.blocks.includes(file)) plan.state.blocks.push(file)
      continue
    }
    const { text: before, edited } = result
    if (block !== undefined) plan.state.blocks.push(file)
    if (edited.text === (before ?? '')) {
      if (block !== undefined) plan.changes.push({ ...change, action: 'current' })
      continue
    }
    const hasOldBlock = before?.includes(RULES_BLOCK_START) === true
    const action = block === undefined ? 'remove' : hasOldBlock ? 'update' : 'add'
    plan.changes.push({ ...change, action })
    rewrite(planning, file, {
      before,
      after: edited.text,
      isEmpty: (text) => text.trim() === '',
    })
  }
}

/** 有没处理完的文件：读不出来，或标记坏了。uninstall 时要留着账本，等修好了再来一次 */
export function hasUnresolved({ state }: Plan): boolean {
  return [state.mcp, state.hooks, state.blocks].some((part) => Object.keys(part).length > 0)
}
