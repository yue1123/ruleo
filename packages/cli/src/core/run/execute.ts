/** run 阶段的入口：执行选中的那一条；一次可以执行几条的命令，选中的几条同时跑、互不影响 */

import type { Outcome } from './outcome.ts'
import type { Environment } from './context.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { Runnable, RegisteredCommand } from '../registry/create.ts'

import { invoke } from './invoke.ts'
import { createContext } from './context.ts'
import { runConcurrently } from './concurrent.ts'
import { withConsoleOnStderr } from './console.ts'

export interface Plan {
  command: RegisteredCommand
  /** 要执行的：普通命令自己，或选中的子命令。`multiple` 的命令可以有几条，也可以一条都没有 */
  selected: Runnable[]
  args: ArgumentValues
}

export function execute(plan: Plan, environment: Environment): Promise<Outcome[]> {
  const { command, selected, args } = plan
  const { trace, io } = environment
  const isMultiple = command.multiple === true
  const runOne = (runnable: Runnable): Promise<Outcome> => {
    const context = createContext(environment, {
      args,
      options: runnable.options,
      // 几条同时跑时，日志要看得出是谁说的
      label: isMultiple ? runnable.name : undefined,
    })
    return invoke(runnable, context, trace, { canSetExitCode: !isMultiple })
  }
  return withConsoleOnStderr(io.stderr, () =>
    isMultiple
      ? runConcurrently(selected, runOne)
      : Promise.all(selected.map((runnable) => runOne(runnable))),
  )
}
