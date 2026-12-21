/** 加载 `run` 所在的模块。插件的模块只在这里加载：`--help` 和别的命令都不会碰到它 */

import type { ErrorSource } from '../errors.ts'
import type { Handler } from '../../api/command.ts'
import type { Runnable } from '../registry/create.ts'

import { cliError, errorMessage } from '../errors.ts'

export async function loadHandler(runnable: Runnable): Promise<Handler> {
  const { name, plugin, run } = runnable
  let module: unknown
  try {
    module = await run()
  } catch (error) {
    throw cliError('PLUGIN_LOAD_FAILED', crashMessage(runnable, error), {
      cause: error,
      source: sourceOf(runnable),
    })
  }
  const handler =
    typeof module === 'object' && module !== null && 'run' in module ? module.run : undefined
  if (typeof handler !== 'function') {
    throw cliError(
      'PLUGIN_INVALID_MODULE',
      `插件「${plugin}」的 ${name} 加载的模块要导出 run(context) 函数，把声明里的 run 指向这样的模块。`,
      { source: sourceOf(runnable) },
    )
  }
  return handler as Handler
}

/** 插件出错时的报错。内置插件不在 ruleo.config.ts 里，去不掉、也不归使用者修 */
export function crashMessage({ name, plugin, isBuiltin }: Runnable, error: unknown): string {
  return isBuiltin === true
    ? `升级 @ruleo/cli 后重试，还不行就把加上 --debug 的输出反馈给维护者：内置的 ${name} 出错了：${errorMessage(error)}`
    : `插件「${plugin}」的 ${name} 出错了，修复插件或从 ruleo.config.ts 里去掉它：${errorMessage(error)}`
}

export function sourceOf({ plugin, isBuiltin }: Runnable): ErrorSource {
  return { plugin, isBuiltin: isBuiltin === true }
}
