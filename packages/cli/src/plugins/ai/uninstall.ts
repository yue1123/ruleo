/**
 * `pnpm ruleo ai uninstall`：撤回 ruleo 写过的内容，可以只撤某几个工具的。
 *
 * - 写了 --tool：只撤这几个
 * - 没写，接着终端：列出来勾选，默认全选；--yes、--dry-run、--json 和没有终端时不问，全部撤回
 *
 * 只撤一部分时记进 config.json 的 excludedTools，以后 pull 和 status 都跳过它们；
 * 剩下没有在用的工具了，就等同全部撤回，连这个范围的数据一起删。
 */

import type { AiState } from './state.ts'
import type { ScopeReport } from './report.ts'
import type { Scope, ToolId } from './tools.ts'
import type { uninstallArguments } from './index.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { apply } from './apply.ts'
import { withLock } from './lock.ts'
import { toResult } from './report.ts'
import { pickTools } from './prompt.ts'
import { emptyDesired } from './sync.ts'
import { TOOLS, TOOL_IDS } from './tools.ts'
import { forgetApprovals } from './approvals.ts'
import { defineRun, UsageError } from '../../index.ts'
import { ownersOf, ledgerFiles, splitLedger } from './ledger.ts'
import { readState, otherScopes, removeScope, writeConfig } from './state.ts'
import { describeScope, selectedTools, installedTools, connectedScopes } from './scopes.ts'

interface Target extends ConnectedScope {
  state: AiState
  /** 这个范围里接入着的工具：在用的、init 时写了 --tool 的、账本里还有它的内容的 */
  tools: ToolId[]
}

export const run = defineRun<typeof uninstallArguments>(async (context) => {
  const { args, mode } = context
  const isDryRun = args['dry-run'] === true
  const targets = await targetsOf(context, args.scope)

  // 写了 --yes、--dry-run、--json，或者没有终端：不提问
  const canAsk = !isDryRun && !mode.json && args.yes !== true
  const choice =
    args.tool.length > 0
      ? namedTools(args.tool, targets)
      : canAsk
        ? await askTools(context, targets)
        : 'all'
  // 取消：和在 shell 里按 Ctrl+C 一样以 130 退出，什么都不改
  if (choice === 'cancelled') return { ok: false, exitCode: 130 }
  const chosen = choice === 'all' ? undefined : choice

  const options = { isDryRun, isForced: args.force === true }
  const remove = async () => {
    const scopes: ScopeReport[] = []
    // 提问时没有拿锁，账本可能被自动同步改过：重新读一次
    const latest = await targetsOf(context, args.scope)
    for (const target of latest) {
      const removed = chosen ?? target.tools
      const isPartial = chosen !== undefined && hasRemaining(target, removed)
      if (isPartial && removed.every((tool) => !target.tools.includes(tool))) continue
      scopes.push(
        isPartial
          ? await removeTools(context, target, removed, options)
          : await removeAll(context, target, options),
      )
    }
    return toResult(
      {
        action: 'uninstall',
        dryRun: isDryRun,
        scopes,
        ...(chosen !== undefined && { only: chosen }),
      },
      mode,
    )
  }
  return isDryRun ? remove() : withLock(remove)
})

async function targetsOf(context: AiContext, scope: Scope | undefined): Promise<Target[]> {
  const connected = await connectedScopes(context.root, scope)
  const targets: Target[] = []
  for (const item of connected) {
    const state = await readState(item.location)
    targets.push({ ...item, state, tools: connectedTools(item, state) })
  }
  return targets
}

function namedTools(names: ToolId[], targets: Target[]): ToolId[] {
  const tools = [...new Set(names)]
  for (const tool of tools) requireConnected(tool, targets)
  return tools
}

/** 接着终端时勾选；全勾上就是全部撤回 */
async function askTools(
  context: AiContext,
  targets: Target[],
): Promise<ToolId[] | 'all' | 'cancelled'> {
  const choices = TOOL_IDS.filter((tool) => targets.some(({ tools }) => tools.includes(tool)))
  if (context.terminal === undefined || choices.length === 0) return 'all'
  const picked = await pickTools(choices, context, context.terminal)
  if (picked === undefined) return 'cancelled'
  return picked.length === choices.length ? 'all' : picked
}

function connectedTools({ config, location }: ConnectedScope, state: AiState): ToolId[] {
  const used = new Set(usedTools(config))
  const excluded = new Set(config.excludedTools)
  const recorded = new Set<ToolId>()
  for (const file of ledgerFiles(state)) {
    const owners = ownersOf(location, file)
    // 几个工具共用的文件，有人在用就是他的；都没在用（工具从机器上删掉了）时，没卸载过的都算
    const candidates =
      owners.length > 1
        ? owners.some((tool) => used.has(tool))
          ? []
          : owners.filter((tool) => !excluded.has(tool))
        : owners
    for (const tool of candidates) recorded.add(tool)
  }
  return TOOL_IDS.filter((tool) => used.has(tool) || recorded.has(tool))
}

/** 选中的里面在用的；init 时写明了 --tool 的，没装也算（它随时可能装回来） */
function usedTools(config: ConnectedScope['config']): ToolId[] {
  const selected = selectedTools(config)
  if (config.tools !== undefined) return selected
  const installed = new Set(installedTools())
  return selected.filter((tool) => installed.has(tool))
}

function requireConnected(tool: ToolId, targets: Target[]): void {
  if (targets.some(({ tools }) => tools.includes(tool))) return
  const { label } = TOOLS[tool]
  const isExcluded = targets.some(({ config }) => config.excludedTools?.includes(tool))
  const others = TOOL_IDS.filter((item) => targets.some(({ tools }) => tools.includes(item)))
  throw new UsageError(
    isExcluded
      ? `不用再卸载：${label} 已经卸载过了，要装回来运行 pnpm ruleo ai install --tool ${tool}。`
      : `换成接入过的工具（${others.length === 0 ? '现在一个都没有' : others.join('、')}）：${label} 没有接入过，没有可以卸载的。`,
    { code: 'AI_TOOL_NOT_CONNECTED' },
  )
}

/** 撤掉这些以后，还有没有在用的工具 */
function hasRemaining({ config }: Target, removed: ToolId[]): boolean {
  return usedTools(config).some((tool) => !removed.includes(tool))
}

interface RemoveOptions {
  isDryRun: boolean
  isForced: boolean
}

async function removeAll(
  context: AiContext,
  target: Target,
  options: RemoveOptions,
): Promise<ScopeReport> {
  const { location, state } = target
  const description = describeScope(target, state.rev)
  const { changes, isUnresolved } = await apply(context, location, {
    ...options,
    desired: emptyDesired(),
    state,
    rev: state.rev,
  })
  // 有没撤完的：账本和团队仓库留着，修好那个文件再来一次
  if (!isUnresolved && !options.isDryRun) {
    const others = await otherScopes(location)
    if (others.every(({ config, isGone }) => isGone || config.repo !== target.config.repo)) {
      await forgetApprovals(target.config.repo)
    }
    await removeScope(location)
  }
  return { ...description, changes }
}

async function removeTools(
  context: AiContext,
  target: Target,
  removed: ToolId[],
  options: RemoveOptions,
): Promise<ScopeReport> {
  const { location, config, state } = target
  const remaining = new Set(usedTools(config).filter((tool) => !removed.includes(tool)))
  const shared = new Set<string>()
  const sharers = new Set<ToolId>()
  const { taken, rest } = splitLedger(state, (file) => {
    const owners = ownersOf(location, file)
    if (owners.every((tool) => !removed.includes(tool))) return false
    const users = owners.filter((tool) => remaining.has(tool))
    if (users.length === 0) return true
    shared.add(file)
    for (const tool of users) sharers.add(tool)
    return false
  })
  if (shared.size > 0) {
    context.log.info(
      `留下 ${String(shared.size)} 个共用的文件：${[...sharers].map((tool) => TOOLS[tool].label).join('、')} 还在用。`,
    )
  }
  const excluded = new Set([...(config.excludedTools ?? []), ...removed])
  const next = { ...config, excludedTools: TOOL_IDS.filter((tool) => excluded.has(tool)) }
  // 先记下再撤：撤到一半出错，下次 pull 会接着撤，不会把它装回来
  if (!options.isDryRun) await writeConfig(location, next)
  const { changes } = await apply(context, location, {
    ...options,
    desired: emptyDesired(),
    state: taken,
    rest,
    rev: state.rev,
  })
  return { ...describeScope({ location, config: next }, state.rev), changes }
}
