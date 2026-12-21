/** 执行一条命令或子命令：加载模块、调用、检查返回值，并把各种失败归类成带 code 的 CliError */

import type { Trace } from '../trace.ts'
import type { Finished } from './outcome.ts'
import type { ContextOf } from '../../api/context.ts'
import type { Runnable } from '../registry/create.ts'
import type { ArgumentValues } from '../../api/arguments.ts'

import { checkResult } from './result.ts'
import { formatDuration } from '../trace.ts'
import { isUsageError } from '../../api/errors.ts'
import { CliError, cliError, isWebAddress } from '../errors.ts'
import { sourceOf, loadHandler, crashMessage } from './load.ts'

/**
 * 失败时抛 CliError：一次只执行一条的让它一路抛到最外层，几条一起执行的在 concurrent.ts 里接住、记到这一条上。
 * `canSetExitCode`：几条一起跑时没法各按各的退出码退出，设了就算返回值不对
 */
export async function invoke(
  runnable: Runnable,
  context: ContextOf<ArgumentValues, unknown>,
  trace: Trace,
  { canSetExitCode }: { canSetExitCode: boolean },
): Promise<Finished> {
  const { name, plugin } = runnable
  const start = performance.now()
  const handler = await loadHandler(runnable)
  const loaded = performance.now()
  trace.step(`加载 ${name} 的模块（${formatDuration(loaded - start)}）`)

  let returned: unknown
  try {
    returned = await handler(context)
  } catch (error) {
    throw fromPlugin(runnable, error)
  }
  const result = checkResult(runnable, returned, {
    canSetExitCode,
    isJson: context.mode.json,
  })
  const end = performance.now()
  trace.step(`执行 ${name}（${formatDuration(end - loaded)}）`)
  return { name, plugin, status: result.ok ? 'ok' : 'issues', durationMs: end - start, result }
}

/**
 * 插件抛 UsageError 是在告诉使用者怎么改，原样输出；其他异常都算插件自己出错。
 * 内核服务（经上下文调用的 workspace）报的错不是插件的错：已经带着 code 和改法，原样往外传。
 */
function fromPlugin(runnable: Runnable, error: unknown): CliError {
  if (error instanceof CliError) return error
  if (isUsageError(error)) {
    return new CliError(error.code ?? 'PLUGIN_USAGE', 'usage', error.message, {
      cause: error,
      docs: pluginDocumentation(runnable, error.docs),
      source: sourceOf(runnable),
    })
  }
  return cliError('PLUGIN_CRASHED', crashMessage(runnable, error), {
    cause: error,
    source: sourceOf(runnable),
  })
}

/**
 * 内置命令的报错默认链到命令参考里这个命令的那一节（子命令也链到命令那一节，`check turbo` 是 `#check`）。
 * 外部插件只认完整地址：站内路径接在 ruleo 的文档站后面，指不到它自己的文档
 */
function pluginDocumentation(
  { name, isBuiltin }: Runnable,
  written: string | undefined,
): string | undefined {
  if (isBuiltin !== true)
    return written !== undefined && isWebAddress(written) ? written : undefined
  const [command = name] = name.split(' ', 1)
  return written ?? `/cli/reference#${command}`
}
