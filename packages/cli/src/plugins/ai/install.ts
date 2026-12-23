/**
 * `pnpm ruleo ai install --tool <工具>`：把单独卸载过的、init 时没选的工具加回来，马上写进它的内容。
 * 不拉取团队仓库，用上次拉下来的版本：其他工具现在是什么版本，它就是什么版本。
 */

import type { ScopeReport } from './report.ts'
import type { installArguments } from './index.ts'

import { TOOLS } from './tools.ts'
import { withLock } from './lock.ts'
import { revisionOf } from './git.ts'
import { toResult } from './report.ts'
import { readState } from './state.ts'
import { apply, desiredOf } from './apply.ts'
import { ownersOf, splitLedger } from './ledger.ts'
import { defineRun, ruleoCommand } from '../../index.ts'
import {
  describeScope,
  selectedTools,
  installedTools,
  connectedScopes,
  requireTeamRepository,
} from './scopes.ts'

export const run = defineRun<typeof installArguments>((context) => {
  const { args, log, mode } = context
  const isDryRun = args['dry-run'] === true
  const tools = [...new Set(args.tool)]
  const install = async () => {
    const connected = await connectedScopes(context.root, args.scope)
    // 两个范围都接入了、只在其中一个卸载过：只加回那一个。都选着时全部检查一遍
    const lacking = connected.filter(({ config }) =>
      tools.some((tool) => !selectedTools(config).includes(tool)),
    )
    const scopes: ScopeReport[] = []
    const targets = lacking.length > 0 ? lacking : connected
    for (const { location, config } of targets) {
      const next = {
        ...config,
        tools: config.tools && [...new Set([...config.tools, ...tools])],
        excludedTools: config.excludedTools?.filter((tool) => !tools.includes(tool)),
      }
      const scope = { location, config: next }
      const rev = await revisionOf(requireTeamRepository(scope), context)
      const present = tools.filter((tool) => installedTools().includes(tool))
      for (const tool of tools) {
        if (present.includes(tool)) continue
        log.warn(
          `${TOOLS[tool].label} 没装（没有 ~/${TOOLS[tool].home}）：记下了，装好以后运行 ${ruleoCommand()} ai pull`,
        )
      }
      const state = await readState(location)
      const { desired, distribution } = await desiredOf(context, scope, { tools: present, state })
      const { taken, rest } = splitLedger(state, (file) =>
        ownersOf(location, file).some((tool) => present.includes(tool)),
      )
      const { changes, state: written } = await apply(context, location, {
        config: next,
        desired,
        state: taken,
        rest,
        rev,
        isForced: args.force === true,
        isDryRun,
      })
      scopes.push({ ...describeScope(scope, rev, written), ...distribution, changes })
    }
    return toResult({ action: 'install', dryRun: isDryRun, scopes, only: tools }, mode)
  }
  return isDryRun ? install() : withLock(context, install)
})
