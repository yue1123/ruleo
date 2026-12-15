/**
 * 四条子命令共用的实现：init 接入团队仓库；pull、status、uninstall 都是「算出计划、看要不要执行」，只差三处：
 * pull 先拉取团队仓库，status 只看不改，uninstall 的期望是空的（全部撤回）。
 * 不提问：要覆盖、要删别人的东西都靠 --force 写明（ruleo 的约定是没有终端时不提问，有终端时也一样处理，行为好预测）。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { rm, rename } from 'node:fs/promises'

import type { Desired } from './sync.ts'
import type { Scope, ToolId } from './tools.ts'
import type { initArguments } from './index.ts'
import type { Result, Context } from '../../index.ts'
import type { Report, ScopeReport } from './report.ts'
import type { AiConfig, ScopeLocation } from './state.ts'

import { readTeam } from './team.ts'
import { compare } from './compare.ts'
import { toResult } from './report.ts'
import { literalVariables } from './mcp.ts'
import { UsageError } from '../../index.ts'
import { TOOLS, TOOL_IDS, TRANSPORTS } from './tools.ts'
import {
  locate,
  readState,
  readConfig,
  writeState,
  removeScope,
  writeConfig,
  teamRepositoryOf,
} from './state.ts'
import {
  revisionOf,
  writeExclude,
  excludeFileOf,
  excludeMarkers,
  cloneTeamRepository,
  refreshTeamRepository,
} from './git.ts'
import {
  applyPlan,
  createPlan,
  desiredFor,
  pendingState,
  emptyDesired,
  hasUnresolved,
  relativeInside,
  keptDirectories,
} from './sync.ts'

/** pull、status、uninstall 用到的上下文：都有 --scope，pull 和 uninstall 还有 --force、--dry-run */
type SyncContext = Pick<Context, 'env' | 'log' | 'mode' | 'root' | 'signal'> & {
  args: { scope?: Scope; force?: boolean; 'dry-run'?: boolean }
}

type SyncAction = 'pull' | 'status' | 'uninstall'

/** 机器上装了哪些工具：家目录里有它的目录 */
function installedTools(): ToolId[] {
  return TOOL_IDS.filter((tool) => existsSync(path.join(homedir(), TOOLS[tool].home)))
}

export async function initialize(context: Context<typeof initArguments>): Promise<Result> {
  const { args, root, cwd } = context
  const scope: Scope = args.scope ?? (path.resolve(root) === homedir() ? 'user' : 'workspace')
  const location = locate(scope, root)
  const existing = await readConfig(location)
  if (existing !== undefined && args.force !== true) {
    throw new UsageError(
      `要换成 ${args.repo} 就加上 --force 重新 init；要同步内容运行 pnpm ruleo ai pull：这里已经接入了 ${existing.repo}。`,
      { code: 'AI_ALREADY_INITIALIZED' },
    )
  }
  // 本地路径记成绝对路径：以后从哪个目录 pull 都找得到
  const local = path.resolve(cwd, args.repo)
  const repository = existsSync(local) ? local : args.repo

  // 先克隆到旁边、检查过再换上：失败时原来的接入不受影响
  const target = teamRepositoryOf(location)
  const incoming = `${target}.incoming`
  await rm(incoming, { recursive: true, force: true })
  await cloneTeamRepository(repository, incoming, context)
  try {
    await readTeam(incoming)
  } catch (error) {
    await rm(incoming, { recursive: true, force: true })
    throw error
  }
  await rm(target, { recursive: true, force: true })
  await rename(incoming, target)

  const tools = args.tool.length === 0 ? undefined : [...new Set(args.tool)]
  const config: AiConfig = { version: 1, scope, repo: repository, tools }
  await writeConfig(location, config)

  const rev = await revisionOf(target, context)
  const scopeData = describeScope(location, config, rev, installedTools())
  const data: Report = { action: 'init', dryRun: false, scopes: [{ ...scopeData, changes: [] }] }
  return toResult(data, context.mode)
}

function describeScope(
  location: ScopeLocation,
  config: AiConfig,
  rev: string | undefined,
  installed: ToolId[],
): Omit<ScopeReport, 'changes'> {
  const selected = config.tools ?? [...TOOL_IDS]
  return {
    scope: location.scope,
    base: location.base,
    repo: config.repo,
    rev,
    tools: selected.filter((tool) => installed.includes(tool)),
    missingTools: (config.tools ?? []).filter((tool) => !installed.includes(tool)),
  }
}

/** 这次要处理的范围：写了 --scope 就是它，否则是接入过的全部 */
async function initializedScopes({ args, root }: SyncContext) {
  const scopes: Scope[] = args.scope === undefined ? ['workspace', 'user'] : [args.scope]
  const found: { location: ScopeLocation; config: AiConfig }[] = []
  for (const scope of scopes) {
    const location = locate(scope, root)
    const config = await readConfig(location)
    if (config !== undefined) found.push({ location, config })
  }
  if (found.length === 0) {
    const scopeHint = args.scope === undefined ? '' : ` --scope ${args.scope}`
    throw new UsageError(`先接入团队仓库：pnpm ruleo ai init <git 地址或本地路径>${scopeHint}。`, {
      code: 'AI_NOT_INITIALIZED',
    })
  }
  return found
}

export async function synchronize(context: SyncContext, action: SyncAction): Promise<Result> {
  const { args, log } = context
  const isDryRun = action === 'status' || args['dry-run'] === true
  const isForced = args.force === true
  const installed = installedTools()
  const scopes: ScopeReport[] = []
  const initialized = await initializedScopes(context)
  for (const { location, config } of initialized) {
    const repositoryDirectory = teamRepositoryOf(location)
    const state = await readState(location)
    let desired = emptyDesired()
    let description = describeScope(location, config, state.rev, installed)
    if (action !== 'uninstall') {
      if (!existsSync(repositoryDirectory)) {
        throw new UsageError(
          `重新接入：pnpm ruleo ai init ${config.repo} --force${location.scope === 'user' ? ' --scope user' : ''}（团队仓库的克隆不见了：${repositoryDirectory}）。`,
          { code: 'AI_TEAM_REPO_MISSING' },
        )
      }
      if (action === 'pull') {
        const failure = await refreshTeamRepository(repositoryDirectory, context)
        if (failure !== undefined) {
          log.warn(`拉取团队仓库失败，用的是上次拉下来的版本：${failure}`)
        }
      }
      const rev = await revisionOf(repositoryDirectory, context)
      description = describeScope(location, config, rev, installed)
      for (const tool of description.missingTools) {
        log.warn(`${TOOLS[tool].label} 没装（没有 ~/${TOOLS[tool].home}），跳过`)
      }
      const team = await readTeam(repositoryDirectory)
      desired = desiredFor(team, description.tools, location)
      for (const warning of unsupportedWarnings(desired)) log.warn(warning)
      for (const warning of literalVariableWarnings(desired)) log.warn(warning)
    }
    const plan = await createPlan({ desired, state, isForced })
    if (!isDryRun) {
      await writeState(location, pendingState(state, plan.state))
      await applyPlan(plan, keptDirectories(location))
      if (location.scope === 'workspace') await syncExclude(context, location, plan.state)
      await (action === 'uninstall' && !hasUnresolved(plan)
        ? removeScope(location)
        : writeState(location, { ...plan.state, rev: description.rev }))
    }
    scopes.push({ ...description, changes: plan.changes })
  }
  return toResult({ action, dryRun: isDryRun, scopes }, context.mode)
}

/** 工具不支持传输方式、没写进去的服务：告诉使用者是哪个、怎么改 */
function unsupportedWarnings(desired: Desired): string[] {
  return desired.unsupported.map(({ tool, server }) => {
    const { label, unsupportedTransports = [] } = TOOLS[tool]
    const supported = TRANSPORTS.filter((transport) => !unsupportedTransports.includes(transport))
    return `在团队仓库的 mcp/mcp.json 里把 ${server.name} 的 transport 换成 ${supported.join('、')}，或用 tools 不发给 ${label}：${label} 不支持 ${server.transport}，没有写 ${server.name}。`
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
  return [
    `在团队仓库的 mcp/mcp.json 里换个写法，或用 tools 不发给 Codex：Codex 不展开 \${变量}，${places.join('、')} 会原样传给服务；它只认同名的 env（"KEY": "\${KEY}"）、整个是 \${变量} 的请求头和 Authorization 的 "Bearer \${变量}"。`,
  ]
}

/** 项目里 ruleo 写的文件（副本和新建的文件）写进 .git/info/exclude，不出现在 git status 里 */
async function syncExclude(
  context: SyncContext,
  location: ScopeLocation,
  state: { files: Record<string, string>; created: string[] },
) {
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
