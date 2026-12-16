/**
 * 算计划、执行计划：pull、status、install、uninstall 都走这里，只差「期望是什么」和「看账本的哪一部分」。
 * 只看不改时（status、--dry-run）只算计划。
 */

import path from 'node:path'
import { mkdir } from 'node:fs/promises'

import type { ToolId } from './tools.ts'
import type { Desired } from './desired.ts'
import type { Plan, Change } from './plan.ts'
import type { Distribution } from './roles.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'
import type { AiState, OtherScope, ScopeLocation } from './state.ts'

import { readTeam } from './team.ts'
import { distribute } from './roles.ts'
import { desiredFor } from './desired.ts'
import { AUTO_SYNC } from './hook-file.ts'
import { literalVariables } from './mcp.ts'
import { addHooks } from './hook-targets.ts'
import { TOOLS, TRANSPORTS } from './tools.ts'
import { holdSkills } from './skill-targets.ts'
import { compareStrings } from '../../index.ts'
import { requireTeamRepository } from './scopes.ts'
import { writeState, otherScopes } from './state.ts'
import { createPlan, hasUnresolved } from './plan.ts'
import { hookToolOf, mergeLedgers } from './ledger.ts'
import { readMaybe, relativeInside } from './files.ts'
import { applyPlan, keptDirectories } from './write-plan.ts'
import { writeLauncher, removeLauncher } from './launcher.ts'
import { pruneScripts, hookDirectory, deliverScripts } from './hooks.ts'
import { writeExclude, excludeFileOf, mainCheckoutOf, excludeMarkers } from './git.ts'

/** 团队仓库（上次拉下来的版本）按选的角色要给这些工具写什么；写不了的地方警告 */
export async function desiredOf(
  context: AiContext,
  scope: ConnectedScope,
  { tools, state }: { tools: ToolId[]; state: AiState },
): Promise<{ desired: Desired; distribution: Distribution }> {
  const { log } = context
  const team = await readTeam(requireTeamRepository(scope))
  const { content, missing, ...distribution } = distribute(team, scope.config.roles ?? [])
  for (const role of missing) {
    log.warn(`运行 pnpm ruleo ai role 重新选：团队仓库里没有角色 ${role} 了，按没选它处理。`)
  }
  const { config, location } = scope
  const desired = desiredFor(content, tools, location)
  await holdSkills(desired, { repo: config.repo, location, skills: content.skills, tools, state })
  for (const warning of unsupportedWarnings(desired)) log.warn(warning)
  for (const warning of literalVariableWarnings(desired)) log.warn(warning)
  const hookWarnings = await addHooks(context, scope, { desired, hooks: content.hooks, tools })
  for (const warning of hookWarnings) log.warn(warning)
  return { desired, distribution }
}

export interface ApplyInput {
  desired: Desired
  /** 账本里这次要看的部分 */
  state: AiState
  /** 账本里这次不动的部分：只处理一个工具时是其他工具的 */
  rest?: AiState
  /** 执行完以后记下的团队仓库提交 */
  rev: string | undefined
  isForced: boolean
  isDryRun: boolean
  /** 自动同步在后台运行：不更新记下的 ruleo 的位置，那是使用者自己运行的那个 */
  isBackground?: boolean
}

export interface Applied {
  changes: Change[]
  /** 有没处理完的文件（读不出来、标记坏了）：账本要留着 */
  isUnresolved: boolean
}

export async function apply(
  context: AiContext,
  location: ScopeLocation,
  { desired, state, rest, rev, isForced, isDryRun, isBackground }: ApplyInput,
): Promise<Applied> {
  const others = await otherScopes(location)
  const plan = await createPlan({ desired, state, rest, others, isForced })
  const applied = { changes: plan.changes, isUnresolved: hasUnresolved(plan) }
  if (isDryRun) return applied
  // 中断以后 git 的结果都不算数（没提交进 git 的、不在 worktree 里的都会判断错）：不能照着这份计划写
  context.signal.throwIfAborted()
  for (const note of hookNotes(plan)) context.log.info(note)
  const withRest = (part: AiState) => (rest === undefined ? part : mergeLedgers(rest, part))
  const next = withRest(plan.state)
  // 动手之前先记上要新增的，已有的照旧按原来的哈希：写到一半出错时，已经写下去的还认得是 ruleo 的
  await writeState(location, withRest(mergeLedgers(plan.state, state)))
  // 先放好脚本再写配置，写完才清理没人用的：任何时候配置里写着的脚本都在
  await deliverScripts(desired.scripts)
  const inUse = others.filter(({ isGone }) => !isGone).map((other) => other.state)
  const isSyncing = [next, ...inUse].some((ledger) => hasHook(ledger, AUTO_SYNC))
  if (isSyncing && !isBackground) await writeLauncher(context.self)
  await applyPlan(plan, keptDirectories(location))
  await prepareDirectories(location, plan)
  if (location.scope === 'workspace') await syncExclude(context, location, next)
  await writeState(location, { ...next, rev })
  const gone = others.filter(({ isGone }) => isGone)
  await pruneScripts([
    next,
    ...inUse,
    ...(await Promise.all(gone.map((other) => writtenHooks(other)))),
  ])
  if (!isSyncing) await removeLauncher()
  return applied
}

function hasHook({ hooks }: AiState, name: string): boolean {
  return Object.values(hooks).some((records) => records[name] !== undefined)
}

/**
 * 项目目录已经没了的（删掉的 worktree）：它写进主检出里的 hook 还在运行，脚本不能删。
 * 只算配置里现在还写着那个脚本目录的，换过版本、删掉了的不算
 */
async function writtenHooks({ state }: OtherScope): Promise<AiState> {
  const hooks: AiState['hooks'] = {}
  for (const [file, records] of Object.entries(state.hooks)) {
    const content = await readMaybe(file)
    const text = content?.toString('utf8') ?? ''
    hooks[file] = Object.fromEntries(
      Object.entries(records).filter(([name, { version }]) =>
        text.includes(hookDirectory(name, version)),
      ),
    )
  }
  return { ...state, hooks }
}

/** Codex 只在 worktree 里有 .codex/ 时才去主检出读它的 hook：没有就建一个空的，git 看不到空目录 */
async function prepareDirectories({ base }: ScopeLocation, { state }: Plan): Promise<void> {
  for (const file of Object.keys(state.hooks)) {
    const tool = hookToolOf('workspace', file)
    if (tool === undefined || relativeInside(base, file) !== undefined) continue
    const { anchor, file: relative } = TOOLS[tool].hooks.workspace
    if (anchor !== 'main-project') continue
    await mkdir(path.join(base, path.dirname(relative)), { recursive: true })
  }
}

/** 写完 hook 要告诉使用者的：还有谁在用、哪个工具里还要信任一次 */
function hookNotes({ changes, sharedHooks }: Plan): string[] {
  const notes = sharedHooks.map(
    ({ file, name }) => `留下 ${file} 里的 hook ${name}：这个仓库别的 worktree 还在用。`,
  )
  const written = changes.filter(
    ({ kind, action }) => kind === 'hook' && (action === 'add' || action === 'update'),
  )
  const writtenTools = new Set(written.flatMap(({ tools }) => tools))
  for (const tool of writtenTools) {
    const { label, hooks } = TOOLS[tool]
    if (hooks.trustCommand === undefined) continue
    notes.push(
      `在 ${label} 里运行 ${hooks.trustCommand} 信任新的 hook：${label} 不运行没信任过的，内容变了也要重新信任。`,
    )
  }
  return notes
}

/** 工具不支持传输方式、没写进去的服务：告诉使用者是哪个、怎么改 */
function unsupportedWarnings(desired: Desired): string[] {
  return desired.unsupported.map(({ tool, server }) => {
    const { label, unsupportedTransports = [] } = TOOLS[tool]
    const supported = TRANSPORTS.filter((transport) => !unsupportedTransports.includes(transport))
    return `在团队仓库的 ${server.origin} 里把 ${server.name} 的 transport 换成 ${supported.join('、')}，或用 tools 不发给 ${label}：${label} 不支持 ${server.transport}，没有写 ${server.name}。`
  })
}

/** Codex 不展开 `${变量}`：没有对应字段、只能原样写进去的，告诉使用者在哪里、怎么改 */
function literalVariableWarnings(desired: Desired): string[] {
  const codex = [...desired.mcp].flatMap(([, { format, servers }]) =>
    format === 'codex' ? servers : [],
  )
  const places = codex.flatMap((server) =>
    literalVariables(server).map((place) => `${server.name} 的 ${place}`),
  )
  if (places.length === 0) return []
  const origins = [...new Set(codex.map((server) => server.origin))].join('、')
  return [
    `在团队仓库的 ${origins} 里换个写法，或用 tools 不发给 Codex：Codex 不展开 \${变量}，${places.join('、')} 会原样传给服务；它只认同名的 env（"KEY": "\${KEY}"）、整个是 \${变量} 的请求头和 Authorization 的 "Bearer \${变量}"。`,
  ]
}

/** 项目里 ruleo 写的文件（副本和新建的文件）写进 .git/info/exclude，不出现在 git status 里 */
async function syncExclude(context: AiContext, location: ScopeLocation, state: AiState) {
  const exclude = await excludeFileOf(location.base, context)
  if (exclude === undefined) return
  const main = await mainCheckoutOf(location.base, context)
  // 路径从仓库根目录算：hook 配置可能在主检出里，exclude 的每一行对所有 worktree 都生效
  const relativeToRepository = (item: string) => {
    const own = relativeInside(location.base, item)
    return own === undefined ? main && relativeInside(main.root, item) : `${exclude.prefix}${own}`
  }
  const paths = [...Object.keys(state.files), ...state.created]
    .map((item) => relativeToRepository(item))
    .filter((item) => item !== undefined)
  const unique = [...new Set(paths)].toSorted(compareStrings)
  const id = path.basename(location.directory)
  const outcome = await writeExclude(exclude.file, id, unique)
  if (outcome !== 'malformed') return
  const { start, end } = excludeMarkers(id)
  context.log.warn(
    `手动修好或删掉 ${exclude.file} 里 ${start} 到 ${end} 的那一段：标记不成对，ruleo 没有改它。`,
  )
}
