/**
 * 注册表：收集所有插件的命令和子命令，记录每一条来自哪个插件、带着哪份选项。
 * 任何重名都报错，不按加载顺序决定谁生效；插件不能替换、删除别人的命令和子命令。
 */

import type { ArgumentsSpec } from '../../api/arguments.ts'
import type { Plugin, SubcommandDeclaration } from '../../api/plugin.ts'

import { cliError } from '../errors.ts'
import { validatePlugin } from './validate.ts'
import { checkApiVersion } from './api-version.ts'

/** 能执行的一条：普通命令，或子命令 */
export interface Runnable {
  /** 全名：命令名，或 `命令 子命令`（中间一个空格，和命令行上的写法一样） */
  name: string
  plugin: string
  description: string
  /** 懒加载：只在 run 阶段调用 */
  run: () => Promise<unknown>
  /** 使用方传给这个插件的选项 */
  options: unknown
  /** 来自内置插件：它出错时不能让人去 ruleo.config.ts 里去掉它 */
  isBuiltin?: boolean
}

/** 普通命令：执行它自己 */
interface PlainCommand extends Runnable {
  args: ArgumentsSpec
  subcommands?: undefined
  multiple?: undefined
}

export interface RegisteredSubcommand extends Runnable {
  /** 命令行上写在命令名后面的名字 */
  shortName: string
  /** 按它解析命令行：自己声明的，或命令上几条共用的那份 */
  args: ArgumentsSpec
}

/** 带子命令的命令：自己不执行，执行的是选中的子命令 */
export interface ParentCommand {
  name: string
  plugin: string
  description: string
  /** `multiple` 时几条子命令共用的参数；否则是空的，参数在各条子命令上 */
  args: ArgumentsSpec
  /** 键是子命令的短名。命令自己声明的排在前面，后面是别的插件加进来的，按注册顺序 */
  subcommands: Map<string, RegisteredSubcommand>
  /** 一次可以执行几条，不写子命令时全部执行，别的插件能往里加；false 时每次只执行一条 */
  multiple: boolean
  /** 每次只执行一条时，不写子命令执行哪一条（短名）；undefined 是要求写 */
  defaultSubcommand: string | undefined
}

export type RegisteredCommand = ParentCommand | PlainCommand

export interface Registry {
  commands: Map<string, RegisteredCommand>
  /** 注册了哪些插件，按注册顺序 */
  plugins: string[]
}

/** `plugins` 是 ruleo.config.ts 里的；内置插件先注册，注册方式完全一样 */
export function createRegistry(plugins: Plugin[], builtins: Plugin[] = []): Registry {
  const registry: Registry = { commands: new Map(), plugins: [] }
  const all = [...builtins, ...plugins]
  for (const plugin of all) {
    if (registry.plugins.includes(plugin.name)) {
      throw cliError(
        'PLUGIN_DUPLICATE',
        builtins.some((builtin) => builtin.name === plugin.name)
          ? `给 ruleo.config.ts 里名为「${plugin.name}」的插件换个名字：ruleo 的内置插件已经用了这个名字。`
          : `ruleo.config.ts 里有两个名为「${plugin.name}」的插件，去掉重复的一个。`,
      )
    }
    registry.plugins.push(plugin.name)
    // 先看版本：旧版 API 写的插件，声明的形状本来就对不上
    checkApiVersion(plugin)
    validatePlugin(plugin)
    addCommands(registry, plugin, builtins.includes(plugin))
  }
  // 所有命令都注册完再往里加子命令：命令可能来自排在后面的插件
  for (const plugin of all) extendCommands(registry, plugin, builtins.includes(plugin))
  return registry
}

function addCommands(registry: Registry, plugin: Plugin, isBuiltin: boolean): void {
  const commands = Object.entries(plugin.commands ?? {})
  for (const [name, declaration] of commands) {
    // 内核要在读 ruleo.config.ts 之前就知道哪些命令不依赖它，外部插件这时还没加载：写了也不会生效
    if (!isBuiltin && declaration.standalone !== undefined) {
      throw cliError(
        'PLUGIN_INVALID',
        `插件「${plugin.name}」的命令 ${name}：去掉 standalone。只有 ruleo 的内置命令能声明不依赖项目配置，外部插件本身就是从 ruleo.config.ts 加载的。`,
      )
    }
    const existing = registry.commands.get(name)
    if (existing !== undefined) {
      throw cliError(
        'COMMAND_CONFLICT',
        `插件「${plugin.name}」和「${existing.plugin}」都注册了命令 ${name}：给其中一个换个名字。`,
      )
    }
    const base = {
      name,
      plugin: plugin.name,
      description: declaration.description,
      args: declaration.args ?? {},
    }
    if (declaration.subcommands === undefined) {
      const run = requireRun(name, declaration)
      registry.commands.set(name, { ...base, run, options: plugin.options, isBuiltin })
      continue
    }
    const command: ParentCommand = {
      ...base,
      subcommands: new Map(),
      multiple: declaration.multiple === true,
      defaultSubcommand: declaration.default,
    }
    registry.commands.set(name, command)
    addSubcommands(command, plugin, declaration.subcommands, isBuiltin)
  }
}

/** 插件往别的命令里加的子命令 */
function extendCommands(registry: Registry, plugin: Plugin, isBuiltin: boolean): void {
  const extensions = Object.entries(plugin.subcommands ?? {})
  for (const [name, subcommands] of extensions) {
    const command = registry.commands.get(name)
    if (command === undefined) {
      throw cliError(
        'SUBCOMMAND_TARGET_INVALID',
        `插件「${plugin.name}」往 ${name} 里加了子命令，但没有 ${name} 这个命令：检查名字，或把提供 ${name} 的插件加进 ruleo.config.ts。`,
      )
    }
    if (command.multiple !== true) {
      throw cliError(
        'SUBCOMMAND_TARGET_INVALID',
        `插件「${plugin.name}」往 ${name} 里加了子命令，但 ${name} 不收别的插件加的子命令：只有声明了 multiple: true 的命令能加。`,
      )
    }
    addSubcommands(command, plugin, subcommands, isBuiltin)
  }
}

function addSubcommands(
  command: ParentCommand,
  plugin: Plugin,
  subcommands: Record<string, SubcommandDeclaration>,
  isBuiltin: boolean,
): void {
  for (const [shortName, declaration] of Object.entries(subcommands)) {
    const name = `${command.name} ${shortName}`
    const existing = command.subcommands.get(shortName)
    if (existing !== undefined) {
      throw cliError(
        'SUBCOMMAND_CONFLICT',
        `插件「${plugin.name}」和「${existing.plugin}」都注册了子命令 ${name}：给其中一个换个名字。`,
      )
    }
    command.subcommands.set(shortName, {
      name,
      shortName,
      plugin: plugin.name,
      description: declaration.description,
      args: command.multiple ? command.args : (declaration.args ?? {}),
      run: requireRun(name, declaration),
      options: plugin.options,
      isBuiltin,
    })
  }
}

/** validate.ts 已经查过都有 run，这里只是让类型收窄 */
function requireRun(
  name: string,
  { run }: { run?: () => Promise<unknown> },
): () => Promise<unknown> {
  if (run === undefined) throw cliError('INTERNAL', `${name} 没有 run。`)
  return run
}
