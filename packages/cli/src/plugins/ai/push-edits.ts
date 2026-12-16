/**
 * 推回团队的第一步：本地哪些文件要推、对应团队仓库的哪个文件、还原成团队的写法是什么。
 *
 * - 不写文件名时是你改过的规则和 skill（账本里记着、和记下的不一样），新建的要写出来：免得把不想分享的推上去
 * - 「改之前是哪一版」在团队仓库的历史里找：转换后和账本记下的哈希一样的那一版，它就是合并的基准
 * - 推不回去的（MCP、hook、AGENTS.md 里的规则区域）说明到团队仓库里改哪里，不猜
 */

import path from 'node:path'
import { stat, readdir } from 'node:fs/promises'

import type { Change } from './plan.ts'
import type { TeamContent } from './team.ts'
import type { DesiredCopy } from './desired.ts'
import type { ToolId, RuleFormat } from './tools.ts'
import type { AiState, ScopeLocation } from './state.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { TOOLS } from './tools.ts'
import { readTeam } from './team.ts'
import { revisionOf } from './git.ts'
import { ownersOf } from './ledger.ts'
import { createPlan } from './plan.ts'
import { distribute } from './roles.ts'
import { desiredFor } from './desired.ts'
import { restoreRule } from './restore.ts'
import { findVersion } from './git-push.ts'
import { addHooks } from './hook-targets.ts'
import { readState, otherScopes } from './state.ts'
import { UsageError, compareStrings } from '../../index.ts'
import { sha, readMaybe, relativeInside } from './files.ts'
import { parseRule, renderRule, ruleNameOf } from './rules.ts'
import { activeTools, requireTeamRepository } from './scopes.ts'

export interface Edit {
  /** 本地文件的绝对路径 */
  file: string
  /** 在团队仓库里的位置 */
  origin: string
  /** 你改之前团队的那一版；新建的没有 */
  base: Buffer | undefined
  /** 还原成团队写法的内容 */
  content: Buffer
  /** 本地文件的原文：在它上面找密钥，行号对得上你看到的 */
  text: string
  isExecutable: boolean
}

/** 推不了的：说明怎么办 */
export interface Rejected {
  file: string
  message: string
}

interface Collected {
  edits: Edit[]
  rejected: Rejected[]
}

interface Collecting {
  context: AiContext
  location: ScopeLocation
  repository: string
  state: AiState
  content: TeamContent
  tools: ToolId[]
  copies: Map<string, DesiredCopy>
  changes: Map<string, Change>
}

/** `files` 是使用者写的文件或目录（绝对路径）；空的就是改过的全部 */
export async function collectEdits(
  context: AiContext,
  scope: ConnectedScope,
  files: string[],
): Promise<Collected> {
  const { location, config } = scope
  const repository = requireTeamRepository(scope)
  const { content } = distribute(await readTeam(repository), config.roles ?? [])
  const tools = activeTools(config)
  // 还没同意的 skill 照样算在里面：现在用的旧版本你也可能改过
  const desired = desiredFor(content, tools, location)
  await addHooks(context, scope, { desired, hooks: content.hooks, tools })
  const state = await readState(location)
  const others = await otherScopes(location)
  const plan = await createPlan({ desired, state, others, isForced: false })
  const copies = plan.changes.filter(({ kind }) => kind === 'file')
  const collecting: Collecting = {
    context,
    location,
    repository,
    state,
    content,
    tools,
    copies: desired.copies,
    changes: new Map(copies.map((change) => [change.file, change])),
  }
  const found: (Edit | Rejected)[] = []
  if (files.length === 0) {
    for (const { action, file, orphaned } of copies) {
      if (action === 'keep' && orphaned !== true) found.push(await editOf(collecting, file))
    }
    const isPulled = state.rev === (await revisionOf(repository, context))
    found.push(...unsupportedEdits(plan.changes, isPulled))
  } else {
    for (const file of files) found.push(...(await namedEdits(collecting, file)))
  }
  return mergeSameOrigin(found)
}

/** 改过、但推不回去的：MCP 和 hook 的条目、AGENTS.md 里的规则区域 */
function unsupportedEdits(changes: Change[], isPulled: boolean): Rejected[] {
  return changes.flatMap(({ action, kind, file, name, orphaned }) => {
    if (kind === 'rules-block') {
      // 团队有新版本时也是 update，分不清是不是你改的：这时不提
      return action === 'update' && isPulled ? [unsupported(file)] : []
    }
    if (kind === 'file' || action !== 'keep' || orphaned === true) return []
    return [unsupported(file, name)]
  })
}

function unsupported(file: string, name?: string): Rejected {
  const entry = name === undefined ? '' : `（${name}）`
  return {
    file,
    message: `到团队仓库的 rules/、mcp/mcp.json、hooks/ 里改：这里是转换、拼接后的内容${entry}，还原不回去。`,
  }
}

/** 写了名字的：目录就是里面的全部文件，没改过的跳过 */
async function namedEdits(collecting: Collecting, file: string): Promise<(Edit | Rejected)[]> {
  let isDirectory: boolean
  try {
    const stats = await stat(file)
    isDirectory = stats.isDirectory()
  } catch {
    throw new UsageError(`换成存在的文件或目录：没有 ${file}。`, { code: 'AI_PUSH_FILE_NOT_FOUND' })
  }
  if (!isDirectory) return [await namedEdit(collecting, file)]
  const entries = await readdir(file, { recursive: true, withFileTypes: true })
  const names = entries
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((name) => !isUntouched(collecting.changes.get(name)))
    .toSorted(compareStrings)
  const edits: (Edit | Rejected)[] = []
  for (const name of names) edits.push(await namedEdit(collecting, name))
  return edits
}

/** 还是 ruleo 写的那样（update 是团队有了新版本、你没改过） */
function isUntouched(change: Change | undefined): boolean {
  return change?.action === 'current' || change?.action === 'update'
}

function namedEdit(collecting: Collecting, file: string): Promise<Edit | Rejected> | Rejected {
  const { location, changes } = collecting
  const change = changes.get(file)
  if (isUntouched(change)) return { file, message: '不用推：它和团队的一样，你没有改过。' }
  if (change?.action === 'skip') {
    return {
      file,
      message: '改个名字再推：团队仓库里已经有同名的，这一份不是 ruleo 写的，分不清改了什么。',
    }
  }
  if (change?.action === 'keep' && change.orphaned !== true) return editOf(collecting, file)
  const target = newTarget(collecting, file)
  if (target !== undefined) return editOf(collecting, file, target)
  if (ownersOf(location, file).length > 0) return unsupported(file)
  return {
    file,
    message: `先放进工具的规则目录或 skills 目录（${directoriesOf(collecting).join('、')}）再推：这里的文件不知道对应团队仓库的哪里。`,
  }
}

interface Target {
  origin: string
  format?: RuleFormat
}

/** 新建的文件该放到团队仓库的哪里：都放进公共的，已有的 skill 里加文件就放进那个 skill */
function newTarget({ tools, location, content }: Collecting, file: string): Target | undefined {
  for (const tool of tools) {
    const rules = TOOLS[tool].rules[location.scope]
    if (rules?.channel === 'directory') {
      const inside = relativeInside(path.join(location.base, rules.directory), file)
      const name = inside === undefined ? undefined : ruleNameOf(rules.format, inside)
      if (name !== undefined) return { origin: `rules/${name}.md`, format: rules.format }
    }
    const skills = TOOLS[tool].skills[location.scope]
    if (skills === undefined) continue
    const inside = relativeInside(path.join(location.base, skills), file)
    if (inside?.includes('/') !== true) continue
    const [name = '', ...rest] = inside.split('/')
    const existing = content.skills.find((skill) => skill.name === name)
    return { origin: [existing?.origin ?? `skills/${name}`, ...rest].join('/') }
  }
  return undefined
}

function directoriesOf({ tools, location: { scope } }: Collecting): string[] {
  const directories = tools.flatMap((tool) => {
    const { rules, skills } = TOOLS[tool]
    const target = rules[scope]
    return [target?.channel === 'directory' ? target.directory : undefined, skills[scope]]
  })
  return [...new Set(directories.filter((directory) => directory !== undefined))]
}

/** 还原一个文件；`target` 是新建的文件放到哪里，改过的由 ruleo 写它时的来源决定 */
async function editOf(
  collecting: Collecting,
  file: string,
  target?: Target,
): Promise<Edit | Rejected> {
  const { state, copies, context, repository } = collecting
  const source = target ?? copies.get(file)?.source
  const disk = await readMaybe(file)
  if (source === undefined || disk === undefined)
    return { file, message: '重新运行：文件刚被改动过。' }
  const { origin, format } = source
  const { mode } = await stat(file)
  const common = { file, origin, text: disk.toString('utf8'), isExecutable: (mode & 0o111) !== 0 }
  let base: Buffer | undefined
  if (target === undefined) {
    const isWritten = (raw: Buffer) => sha(rendered(raw, format)) === state.files[file]
    const current = await readMaybe(path.join(repository, origin))
    base =
      current !== undefined && isWritten(current)
        ? current
        : await findVersion(repository, origin, isWritten, context)
    if (base === undefined) {
      return {
        file,
        message: `到团队仓库里手动改 ${origin}：历史里找不到你改之前的那一版，分不清哪些是你改的。`,
      }
    }
  }
  if (format === undefined) return { ...common, base, content: disk }
  const restored = restoreRule(format, common.text, base?.toString('utf8'))
  if ('problem' in restored) return { file, message: restored.problem }
  return { ...common, base, content: Buffer.from(restored.source) }
}

/** ruleo 把团队的这一版写进工具时是什么内容 */
function rendered(raw: Buffer, format: RuleFormat | undefined): Buffer | string {
  if (format === undefined) return raw
  return renderRule(format, parseRule('rule', raw.toString('utf8'))).content
}

/** 几个工具里改的是同一条规则：还原后一样就只推一份，不一样要使用者选 */
function mergeSameOrigin(found: (Edit | Rejected)[]): Collected {
  const rejected = found.filter((item) => 'message' in item)
  const restored = found.filter((item) => 'origin' in item)
  const edits: Edit[] = []
  const origins = new Set(restored.map(({ origin }) => origin))
  for (const origin of origins) {
    const group = restored.filter((edit) => edit.origin === origin)
    const [first] = group
    if (first === undefined) continue
    if (group.every(({ content }) => content.equals(first.content))) {
      edits.push(first)
      continue
    }
    for (const { file } of group) {
      rejected.push({
        file,
        message: `写明推哪一份：pnpm ruleo ai push <文件>。${origin} 在几个工具里改得不一样。`,
      })
    }
  }
  return { edits, rejected }
}
