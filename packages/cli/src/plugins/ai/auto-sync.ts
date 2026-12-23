/**
 * `pnpm ruleo ai auto-sync [on | off]`：会话开始时自动在后台 pull，默认关。
 * 不写 on / off 时只看现在开着哪些。开关时马上写进工具，不用再 pull；只动自动同步的那一条，别的内容不管。
 */

import type { ToolId } from './tools.ts'
import type { AiConfig } from './state.ts'
import type { ScopeReport } from './report.ts'
import type { autoSyncArguments } from './index.ts'

import { apply } from './apply.ts'
import { withLock } from './lock.ts'
import { toResult } from './report.ts'
import { readState } from './state.ts'
import { splitHook } from './ledger.ts'
import { AUTO_SYNC } from './hook-file.ts'
import { emptyDesired } from './desired.ts'
import { addHooks } from './hook-targets.ts'
import { TOOLS, TOOL_IDS } from './tools.ts'
import { defineRun, UsageError, ruleoCommand } from '../../index.ts'
import { activeTools, describeScope, selectedTools, connectedScopes } from './scopes.ts'

export const run = defineRun<typeof autoSyncArguments>(async (context) => {
  const { args, mode, root } = context
  const { state: wanted } = args
  const tools = [...new Set(args.tool)]
  if (wanted === undefined && tools.length === 0) {
    const connected = await connectedScopes(root, args.scope)
    const scopes: ScopeReport[] = []
    for (const scope of connected) {
      const state = await readState(scope.location)
      scopes.push({ ...describeScope(scope, undefined, state), changes: [] })
    }
    return toResult({ action: 'auto-sync', dryRun: true, scopes }, mode)
  }
  if (wanted !== 'on' && wanted !== 'off') {
    const flags = tools.map((tool) => ` --tool ${tool}`).join('')
    throw new UsageError(
      `写明开还是关：${ruleoCommand()} ai auto-sync on${flags}，或者 ${ruleoCommand()} ai auto-sync off${flags}。`,
      { code: 'AI_AUTO_SYNC_STATE_REQUIRED' },
    )
  }
  return withLock(context, async () => {
    const connected = await connectedScopes(root, args.scope)
    const selected = new Set(connected.flatMap(({ config }) => selectedTools(config)))
    for (const tool of tools) {
      if (selected.has(tool)) continue
      throw new UsageError(
        `先接入它：${ruleoCommand()} ai install --tool ${tool}（${TOOLS[tool].label} 没有接入，没有可以开关的）。`,
        { code: 'AI_TOOL_NOT_CONNECTED' },
      )
    }
    const scopes: ScopeReport[] = []
    for (const { location, config } of connected) {
      const next = { ...config, autoSync: switchTools(config, tools, wanted === 'on') }
      const scope = { location, config: next }
      const desired = emptyDesired()
      const warnings = await addHooks(context, scope, {
        desired,
        hooks: [],
        tools: activeTools(next),
      })
      for (const warning of warnings) context.log.warn(warning)
      const state = await readState(location)
      const { taken, rest } = splitHook(state, AUTO_SYNC)
      const { changes, state: written } = await apply(context, location, {
        config: next,
        desired,
        state: taken,
        rest,
        rev: state.rev,
        isForced: false,
        isDryRun: false,
      })
      scopes.push({ ...describeScope(scope, state.rev, written), changes })
    }
    return toResult({ action: 'auto-sync', dryRun: false, scopes }, mode)
  })
})

/** 开关以后是哪些；一个都不剩时是 undefined（关着） */
function switchTools(config: AiConfig, tools: ToolId[], isOn: boolean): AiConfig['autoSync'] {
  if (tools.length === 0) return isOn ? 'all' : undefined
  const { autoSync = [] } = config
  if (isOn && autoSync === 'all') return 'all'
  const before = new Set(autoSync === 'all' ? selectedTools(config) : autoSync)
  const next = TOOL_IDS.filter((tool) => (tools.includes(tool) ? isOn : before.has(tool)))
  return next.length === 0 ? undefined : next
}
