/** run 阶段的入口：普通命令执行它自己，组命令执行选中的单项 */

import type { Outcome } from './outcome.ts'
import type { Environment } from './context.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { RegisteredItem, RegisteredCommand } from '../registry/create.ts'

import { invoke } from './invoke.ts'
import { runGroup } from './group.ts'
import { cliError } from '../errors.ts'
import { createContext } from './context.ts'
import { withConsoleOnStderr } from './console.ts'

export interface Plan {
  command: RegisteredCommand
  /** 组命令要跑的单项；普通命令是 undefined */
  items: RegisteredItem[] | undefined
  args: ArgumentValues
}

export function execute(plan: Plan, environment: Environment): Promise<Outcome[]> {
  const { command, items, args } = plan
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
    const { run } = command
    if (run === undefined)
      throw cliError('INTERNAL', `命令 ${command.name} 没有 run，也不是组命令。`)
    const context = createContext(environment, { args, options: command.options })
    return [await invoke({ ...command, run }, context, trace, 'command')]
  })
}
