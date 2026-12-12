/** 写配置和插件时用的函数。除了 definePlugin 记下选项，其余只为带上类型，不做任何处理 */

import type { Handler } from './command.ts'
import type { NoArguments, ArgumentsSpec, InferArguments } from './arguments.ts'
import type { Config, Checked, PluginFactory, PluginDeclaration } from './plugin.ts'

export function defineConfig(config: Config): Config {
  return config
}

/**
 * 声明一条命令的参数，单独写成一个常量：命令的声明引用它，`run` 模块用 `import type` 引用它的类型。
 * 不能和命令写在同一个常量里：`run` 模块反过来引用声明，会成循环引用。
 */
export function defineArguments<const Arguments extends ArgumentsSpec>(spec: Arguments): Arguments {
  return spec
}

/**
 * `run` 模块里用：`export const run = defineRun<typeof deployArguments, DeployOptions>(({ args, options }) => …)`。
 * 第二个类型参数是这个 `run` 要用的插件选项，不用选项时不写。
 */
export function defineRun<Arguments extends ArgumentsSpec = NoArguments, Options = unknown>(
  handler: Handler<InferArguments<Arguments>, Options>,
): Handler<InferArguments<Arguments>, Options> {
  return handler
}

/**
 * 定义插件，返回在 `ruleo.config.ts` 里调用的工厂：`plugins: [deploy({ target: 'staging' })]`。
 * 传给工厂的选项经 `context.options` 交给每个 `run`，类型由各个 `run` 声明的选项决定。
 */
export function definePlugin<const Declaration extends PluginDeclaration>(
  plugin: Checked<Declaration> & Declaration,
): PluginFactory<Declaration> {
  return (...options) => ({ ...plugin, options: options[0] })
}
