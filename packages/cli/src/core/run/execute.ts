/** run 阶段的入口：执行选中的那一条；一次可以执行几条的命令，选中的几条同时跑、互不影响 */

import type { Row } from '../display.ts'
import type { Outcome } from './outcome.ts'
import type { Environment } from './context.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { Runnable, RegisteredCommand } from '../registry/create.ts'

import { invoke } from './invoke.ts'
import { finalStatusOf } from './outcome.ts'
import { createContext } from './context.ts'
import { runConcurrently } from './concurrent.ts'
import { rowProgress, stepProgress } from './progress.ts'

export interface Plan {
  command: RegisteredCommand
  /** 要执行的：普通命令自己，或选中的子命令。`multiple` 的命令可以有几条，也可以一条都没有 */
  selected: Runnable[]
  args: ArgumentValues
}

export function execute(plan: Plan, environment: Environment): Promise<Outcome[]> {
  const { command, selected, args } = plan
  const { trace, display } = environment
  const isMultiple = command.multiple === true

  /** `row`：几条一起跑时，这一条在运行中的显示里的那一行 */
  const runOne = async (runnable: Runnable, row?: Row): Promise<Outcome> => {
    const logged = { hasWarnings: false }
    const context = createContext(environment, {
      args,
      options: runnable.options,
      // 几条同时跑时，日志要看得出是谁说的
      label: isMultiple ? runnable.name : undefined,
      progress: row === undefined ? stepProgress(display) : rowProgress(row),
      onWarn: () => {
        logged.hasWarnings = true
      },
    })
    const finished = await invoke(runnable, context, trace, { canSetExitCode: !isMultiple })
    return { ...finished, ...logged }
  }
  if (!isMultiple) return Promise.all(selected.map((runnable) => runOne(runnable)))

  // 一开始就全部列出来：看得到有几条、跑到哪了
  const rows = new Map(
    selected.map((runnable) => [
      runnable,
      display.add({ label: runnable.name, status: 'waiting' }),
    ]),
  )
  return runConcurrently(selected, async (runnable) => {
    const row = rows.get(runnable)!
    row.update({ status: 'running' })
    try {
      const outcome = await runOne(runnable, row)
      row.update({ status: finalStatusOf(outcome), detail: undefined })
      return outcome
    } catch (error) {
      row.update({ status: 'error', detail: undefined })
      throw error
    }
  })
}
