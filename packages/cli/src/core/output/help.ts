/** `--help`：只读注册表里的声明，不加载任何 `run` 模块；`--json` 时输出结构化的命令列表 */

import type { OptionSpec, PositionalSpec } from '../../api/arguments.ts'
import type { Registry, RegisteredCommand, RegisteredSubcommand } from '../registry/create.ts'

import { GLOBAL_FLAGS } from '../reserved.ts'
import { ruleoCommand } from '../../api/ruleo-command.ts'
import { placeholder, optionSyntax } from '../usage.ts'
import { displayWidth } from '../../api/display-width.ts'

interface HelpArguments {
  options: Record<string, OptionSpec>
  positionals: readonly PositionalSpec[]
}

/** 一条命令或子命令；子命令的名字是全名 `命令 子命令` */
interface HelpEntry {
  name: string
  /** 命令行上也可以写的名字（子命令是短名）；没有时不写这个字段 */
  aliases?: readonly string[]
  description: string
  plugin: string
  /** 命令行上按它解析；`multiple` 的命令和它的子命令是同一份 */
  args: HelpArguments
  /** 命令名后面的词原样交给 run（转发给别的工具）；不是时不写这个字段 */
  passthrough?: true
  /** 下面三个只有带子命令的命令有 */
  subcommands?: HelpEntry[]
  /** 一次可以执行几条，不写时全部执行 */
  multiple?: boolean
  /** 每次只执行一条时，只写命令名执行哪一条（短名） */
  defaultSubcommand?: string
}

/** 不写 command 时输出命令概览；写了 subcommand 时只看这条子命令 */
export function renderHelp(
  registry: Registry,
  options: {
    command: RegisteredCommand | undefined
    subcommand?: RegisteredSubcommand | undefined
    json: boolean
  },
): string {
  const { command, subcommand, json } = options
  if (command === undefined) {
    const entries = Array.from(registry.commands.values(), (each) => describeCommand(each))
    return json ? formatJson(entries) : formatOverview(entries)
  }
  const entry = subcommand === undefined ? describeCommand(command) : describe(subcommand)
  return json ? formatJson([entry]) : formatCommand(entry)
}

function formatJson(commands: HelpEntry[]): string {
  return `${JSON.stringify({ commands }, undefined, 2)}\n`
}

function describeCommand(command: RegisteredCommand): HelpEntry {
  const entry = describe(command)
  if (command.subcommands === undefined) {
    return command.passthrough === undefined ? entry : { ...entry, passthrough: true }
  }
  const { subcommands, multiple, defaultSubcommand } = command
  return {
    ...entry,
    subcommands: Array.from(subcommands.values(), (subcommand) => describe(subcommand)),
    multiple,
    ...(defaultSubcommand !== undefined && { defaultSubcommand }),
  }
}

function describe(target: RegisteredCommand | RegisteredSubcommand): HelpEntry {
  const { name, aliases, description, plugin, args } = target
  return {
    name,
    ...(aliases.length > 0 && { aliases }),
    description,
    plugin,
    args: { options: args.options ?? {}, positionals: args.positionals ?? [] },
  }
}

const GLOBAL_USAGE = Object.keys(GLOBAL_FLAGS)
  .filter((name) => name !== 'help')
  .map((name) => `[--${name}]`)
  .join(' ')

function formatOverview(entries: HelpEntry[]): string {
  const lines = [`用法：${ruleoCommand()} <命令> [参数] ${GLOBAL_USAGE}`, '', '命令：']
  for (const entry of entries) {
    lines.push(
      row(withAliases(entry.name, entry.aliases), `${entry.description}（${entry.plugin}）`),
    )
    const subcommands = entry.subcommands ?? []
    for (const subcommand of subcommands) {
      const name = withAliases(subcommand.name, subcommand.aliases)
      lines.push(row(name, `${subcommand.description}（${subcommand.plugin}）`, 4))
    }
  }
  lines.push('', '全局参数：')
  for (const [name, { short, description }] of Object.entries(GLOBAL_FLAGS)) {
    lines.push(row(`${short === undefined ? '' : `-${short}, `}--${name}`, description))
  }
  lines.push(
    '',
    `运行 ${ruleoCommand()} <命令> --help 查看命令的参数，${ruleoCommand()} <命令> <子命令> --help 查看子命令的。`,
  )
  return `${lines.join('\n')}\n`
}

function formatCommand(entry: HelpEntry): string {
  const options = Object.entries(entry.args.options)
  const { positionals } = entry.args
  const usage = [
    `${ruleoCommand()} ${entry.name}`,
    ...subcommandUsage(entry),
    ...positionals.map((positional) =>
      positional.required === true ? placeholder(positional) : `[${placeholder(positional)}]`,
    ),
    ...options.map(([name, option]) => {
      const text = optionSyntax(name, option)
      return option.required === true ? text : `[${text}]`
    }),
    // 原样转发的命令，命令名后面的全局参数也是交给别的工具的
    ...(entry.passthrough === true ? [] : [GLOBAL_USAGE]),
  ]
  const lines = [`用法：${usage.join(' ')}`, '', `${entry.description}（${entry.plugin}）`]
  if (entry.aliases !== undefined) lines.push(`别名：${entry.aliases.join('、')}`)
  if (entry.passthrough === true) {
    lines.push(
      '',
      `命令名后面写的都原样转发，--help、--json 也一样；ruleo 的全局参数写在命令名前面，如 ${ruleoCommand()} --help ${entry.name}。`,
    )
  }

  if (positionals.length > 0) {
    lines.push('', '位置参数：')
    for (const positional of positionals) {
      lines.push(row(placeholder(positional), positional.description))
    }
  }
  if (options.length > 0) {
    lines.push('', '参数：')
    for (const [name, option] of options) {
      const short = option.short === undefined ? '' : `-${option.short}, `
      lines.push(
        row(`${short}${optionSyntax(name, option)}`, `${option.description}${notes(option)}`),
      )
    }
  }
  if (entry.subcommands !== undefined) lines.push(...formatSubcommands(entry, entry.subcommands))
  return `${lines.join('\n')}\n`
}

/** 用法里子命令的写法；每次只执行一条时，参数在各条子命令上，这里只写 `[参数]` */
function subcommandUsage({ subcommands, multiple, defaultSubcommand }: HelpEntry): string[] {
  if (subcommands === undefined) return []
  if (multiple === true) return ['[子命令...]']
  return [defaultSubcommand === undefined ? '<子命令>' : '[子命令]', '[参数]']
}

function formatSubcommands(entry: HelpEntry, subcommands: HelpEntry[]): string[] {
  if (subcommands.length === 0) {
    return ['', `还没有子命令，插件在 subcommands.${entry.name} 里添加。`]
  }
  const fallback = entry.defaultSubcommand
  const note =
    entry.multiple === true
      ? '（不写时全部执行，可以写几条）'
      : fallback === undefined
        ? ''
        : `（不写时执行 ${fallback}）`
  return [
    '',
    `子命令${note}：`,
    ...subcommands.map(({ name, aliases, description, plugin }) =>
      row(
        withAliases(name.slice(entry.name.length + 1), aliases),
        // 别的插件加进来的标出来源
        plugin === entry.plugin ? description : `${description}（${plugin}）`,
      ),
    ),
    '',
    `运行 ${ruleoCommand()} ${entry.name} <子命令> --help 查看子命令的参数。`,
  ]
}

/** 参数说明后面的补充：必填、可选值、默认值、能不能写多次 */
function notes(option: OptionSpec): string {
  const parts = [
    ...(option.required === true ? ['必填'] : []),
    ...(option.choices === undefined ? [] : [`可选值：${option.choices.join('、')}`]),
    ...(option.default === undefined ? [] : [`默认 ${String(option.default)}`]),
    ...(option.multiple === true ? ['可以写多次'] : []),
  ]
  return parts.length === 0 ? '' : `（${parts.join('；')}）`
}

/** 名字后面跟着别名：`generate, g` */
function withAliases(name: string, aliases: readonly string[] = []): string {
  return [name, ...aliases].join(', ')
}

function row(name: string, description: string, indent = 2): string {
  const padding = Math.max(2, 22 - indent - displayWidth(name))
  return `${' '.repeat(indent)}${name}${' '.repeat(padding)}${description}`
}
