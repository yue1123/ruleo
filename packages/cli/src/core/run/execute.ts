/** run 阶段的入口：普通命令执行它自己，带子命令的执行选中的子命令，组命令执行选中的单项 */

import type { Outcome } from './outcome.ts'
import type { Environment } from './context.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { RegisteredItem, RegisteredCommand, RegisteredSubcommand } from '../registry/create.ts'

import { invoke } from './invoke.ts'
import { runGroup } from './group.ts'
import { cliError } from '../errors.ts'
import { createContext } from './context.ts'
import { withConsoleOnStderr } from './console.ts'

export interface Plan {
  command: RegisteredCommand
  /** 要执行的子命令；命令没有子命令时是 undefined */
  subcommand: RegisteredSubcommand | undefined
  /** 组命令要跑的单项；不是组命令时是 undefined */
  items: RegisteredItem[] | undefined
  args: ArgumentValues
}

export function execute(plan: Plan, environment: Environment): Promise<Outcome[]> {
  const { command, subcommand, items, args } = plan
  const { trace, io } = environment
  return withConsoleOnStderr(io.stderr, async () => {
    if (items !== undefined) {
      // 单项拿到的是组命令的参数，日志带上自己的名字
      return runGroup(items, (item) =>
        invoke(
          item,
          createContext(environment, { args, options: item.options, label: item.name }),
          trace,
          'item',
        ),
      )
    }
    if (subcommand !== undefined) {
      // 子命令和普通命令一样：可以设 exitCode，名字是全名 `命令 子命令`
      const context = createContext(environment, { args, options: subcommand.options })
      return [await invoke(subcommand, context, trace, 'command')]
    }
    const { run } = command
    if (run === undefined)
      throw cliError('INTERNAL', `命令 ${command.name} 没有 run，也不是组命令、没有子命令。`)
    const context = createContext(environment, { args, options: command.options })
    return [await invoke({ ...command, run }, context, trace, 'command')]
  })
}
