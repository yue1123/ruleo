/**
 * 注册表：收集所有插件的命令和子命令，记录每一条来自哪个插件、带着哪份选项。
 * 任何重名都报错（别名和名字算在一起），不按加载顺序决定谁生效；插件不能替换、删除别人的命令和子命令。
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
export interface PlainCommand extends Runnable {
  /** 命令行上也可以写的名字；输出里一律用 `name` */
  aliases: readonly string[]
  args: ArgumentsSpec
  /** 原样交给 run 的命令（声明了 passthrough）：命令名后面的词不解析，全部放进这个名字的位置参数 */
  passthrough?: string
  subcommands?: undefined
  multiple?: undefined
}

export interface RegisteredSubcommand extends Runnable {
  /** 命令行上写在命令名后面的名字 */
  shortName: string
  /** 也可以写在命令名后面的名字 */
  aliases: readonly string[]
  /** 按它解析命令行：自己声明的，或命令上几条共用的那份 */
  args: ArgumentsSpec
}

/** 带子命令的命令：自己不执行，执行的是选中的子命令 */
export interface ParentCommand {
  name: string
  aliases: readonly string[]
  plugin: string
  description: string
  /** `multiple` 时几条子命令共用的参数；否则是空的，参数在各条子命令上 */
  args: ArgumentsSpec
  /** 键是子命令的短名。命令自己声明的排在前面，后面是别的插件加进来的，按注册顺序 */
  subcommands: Map<string, RegisteredSubcommand>
  /** 来自内置插件：和它重名时只能让使用者改自己的 */
  isBuiltin: boolean
  /** 一次可以执行几条，不写子命令时全部执行，别的插件能往里加；false 时每次只执行一条 */
  multiple: boolean
  /** 每次只执行一条时，不写子命令执行哪一条（短名）；undefined 是要求写 */
  defaultSubcommand: string | undefined
}

export type RegisteredCommand = ParentCommand | PlainCommand

export interface Registry {
  /** 键是命令名；按命令名或别名找用 lookupCommand */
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
    const aliases = declaration.aliases ?? []
    const adding = { plugin: plugin.name, name, aliases, isBuiltin }
    claimNames('命令', adding, [name, ...aliases], (each) => lookupCommand(registry, each))
    const base = {
      name,
      aliases,
      plugin: plugin.name,
      description: declaration.description,
      args: declaration.args ?? {},
    }
    if (declaration.subcommands === undefined) {
      const run = requireRun(name, declaration)
      registry.commands.set(name, {
        ...base,
        run,
        passthrough:
          declaration.passthrough === true ? base.args.positionals?.[0]?.name : undefined,
        options: plugin.options,
        isBuiltin,
      })
      continue
    }
    const command: ParentCommand = {
      ...base,
      subcommands: new Map(),
      isBuiltin,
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
    // 写的是命令名，不认别名：别名是给命令行上少打几个字的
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
    const aliases = declaration.aliases ?? []
    const adding = { plugin: plugin.name, name, aliases, isBuiltin }
    claimNames('子命令', adding, [shortName, ...aliases], (each) => lookupSubcommand(command, each))
    command.subcommands.set(shortName, {
      name,
      shortName,
      aliases,
      plugin: plugin.name,
      description: declaration.description,
      args: command.multiple ? command.args : (declaration.args ?? {}),
      run: requireRun(name, declaration),
      options: plugin.options,
      isBuiltin,
    })
  }
}

/** 命令名或别名 → 命令；没有时是 undefined。命令只有十来条，别名直接扫一遍 */
export function lookupCommand(registry: Registry, name: string): RegisteredCommand | undefined {
  return registry.commands.get(name) ?? byAlias(registry.commands, name)
}

/** 子命令名或别名 → 子命令；没有时是 undefined */
export function lookupSubcommand(
  command: ParentCommand,
  name: string,
): RegisteredSubcommand | undefined {
  return command.subcommands.get(name) ?? byAlias(command.subcommands, name)
}

function byAlias<Entry extends { aliases: readonly string[] }>(
  entries: Map<string, Entry>,
  alias: string,
): Entry | undefined {
  for (const entry of entries.values()) {
    if (entry.aliases.includes(alias)) return entry
  }
  return undefined
}

/** 一条命令或子命令，报重名时用 */
interface Claimant {
  plugin: string
  /** 全名 */
  name: string
  aliases: readonly string[]
  isBuiltin?: boolean
}

type Kind = '命令' | '子命令'

/** `adding` 要占用 `names`（它的名字和别名）：哪个已经被别的名字或别名占了就报错 */
function claimNames(
  kind: Kind,
  adding: Claimant,
  names: readonly string[],
  find: (name: string) => Claimant | undefined,
): void {
  for (const written of names) {
    const existing = find(written)
    if (existing === undefined) continue
    const code = kind === '命令' ? 'COMMAND_CONFLICT' : 'SUBCOMMAND_CONFLICT'
    throw cliError(code, conflict(kind, adding, existing, written))
  }
}

/** 两条命令（或子命令）都占了 `written`：说清楚各自是名字还是别名 */
function conflict(kind: Kind, adding: Claimant, existing: Claimant, written: string): string {
  const isAlias = (claimant: Claimant): boolean => claimant.aliases.includes(written)
  // 内置的先注册，撞上的一方是内置的时：内置的名字和别名使用者改不了，只能改自己的
  if (existing.isBuiltin === true && adding.isBuiltin !== true) {
    const target = isAlias(adding)
      ? `${kind} ${adding.name} 的别名 ${written} 换一个`
      : `${kind} ${adding.name} 换个名字`
    const reason = isAlias(existing)
      ? `ruleo 的内置${kind} ${existing.name} 用了 ${written} 作别名`
      : `ruleo 的内置${kind}已经叫这个名字`
    return `给插件「${adding.plugin}」的${target}：${reason}。`
  }
  if (!isAlias(adding) && !isAlias(existing)) {
    return `插件「${adding.plugin}」和「${existing.plugin}」都注册了${kind} ${adding.name}：给其中一个换个名字。`
  }
  // 名字后面接中文空一格，接全角括号的不空
  const note = (claimant: Claimant): string => (isAlias(claimant) ? `（别名 ${written}）` : ' ')
  return `插件「${adding.plugin}」的${kind} ${adding.name}${note(adding)}和「${existing.plugin}」的${kind} ${existing.name}${note(existing)}重名：给其中一个换个名字或别名。`
}

/** validate.ts 已经查过都有 run，这里只是让类型收窄 */
function requireRun(
  name: string,
  { run }: { run?: () => Promise<unknown> },
): () => Promise<unknown> {
  if (run === undefined) throw cliError('INTERNAL', `${name} 没有 run。`)
  return run
}
