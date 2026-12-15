/**
 * 算计划、执行计划：pull、status、install、uninstall 都走这里，只差「期望是什么」和「看账本的哪一部分」。
 * 只看不改时（status、--dry-run）只算计划。
 */

import path from 'node:path'

import type { ToolId } from './tools.ts'
import type { Distribution } from './roles.ts'
import type { Change, Desired } from './sync.ts'
import type { AiState, ScopeLocation } from './state.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { readTeam } from './team.ts'
import { compare } from './compare.ts'
import { writeState } from './state.ts'
import { distribute } from './roles.ts'
import { mergeLedgers } from './ledger.ts'
import { literalVariables } from './mcp.ts'
import { TOOLS, TRANSPORTS } from './tools.ts'
import { requireTeamRepository } from './scopes.ts'
import { writeExclude, excludeFileOf, excludeMarkers } from './git.ts'
import {
  applyPlan,
  createPlan,
  desiredFor,
  pendingState,
  hasUnresolved,
  relativeInside,
  keptDirectories,
} from './sync.ts'

/** 团队仓库（上次拉下来的版本）按选的角色要给这些工具写什么；写不了的地方警告 */
export async function desiredOf(
  { log }: Pick<AiContext, 'log'>,
  scope: ConnectedScope,
  tools: ToolId[],
): Promise<{ desired: Desired; distribution: Distribution }> {
  const team = await readTeam(requireTeamRepository(scope))
  const { content, missing, ...distribution } = distribute(team, scope.config.roles ?? [])
  for (const role of missing) {
    log.warn(`运行 pnpm ruleo ai role 重新选：团队仓库里没有角色 ${role} 了，按没选它处理。`)
  }
  const desired = desiredFor(content, tools, scope.location)
  for (const warning of unsupportedWarnings(desired)) log.warn(warning)
  for (const warning of literalVariableWarnings(desired)) log.warn(warning)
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
}

export interface Applied {
  changes: Change[]
  /** 有没处理完的文件（读不出来、标记坏了）：账本要留着 */
  isUnresolved: boolean
}

export async function apply(
  context: AiContext,
  location: ScopeLocation,
  { desired, state, rest, rev, isForced, isDryRun }: ApplyInput,
): Promise<Applied> {
  const plan = await createPlan({ desired, state, isForced })
  const applied = { changes: plan.changes, isUnresolved: hasUnresolved(plan) }
  if (isDryRun) return applied
  const withRest = (part: AiState) => (rest === undefined ? part : mergeLedgers(rest, part))
  const next = withRest(plan.state)
  await writeState(location, withRest(pendingState(state, plan.state)))
  await applyPlan(plan, keptDirectories(location))
  if (location.scope === 'workspace') await syncExclude(context, location, next)
  await writeState(location, { ...next, rev })
  return applied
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
  const paths = [...Object.keys(state.files), ...state.created]
    .map((item) => relativeInside(location.base, item))
    .filter((item) => item !== undefined)
  const unique = [...new Set(paths)].toSorted(compare)
  const id = path.basename(location.directory)
  const outcome = await writeExclude(exclude, id, unique)
  if (outcome !== 'malformed') return
  const { start, end } = excludeMarkers(id)
  context.log.warn(
    `手动修好或删掉 ${exclude.file} 里 ${start} 到 ${end} 的那一段：标记不成对，ruleo 没有改它。`,
  )
}
