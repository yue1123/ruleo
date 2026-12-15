/** `--help`：只读注册表里的声明，不加载任何 `run` 模块；`--json` 时输出结构化的命令列表 */

import type { OptionSpec, PositionalSpec } from '../../api/arguments.ts'
import type { Registry, RegisteredCommand, RegisteredSubcommand } from '../registry/create.ts'

import { GLOBAL_FLAGS } from '../reserved.ts'
import { placeholder, optionSyntax } from '../usage.ts'

interface HelpArguments {
  options: Record<string, OptionSpec>
  positionals: readonly PositionalSpec[]
}

/** 一条子命令；名字是全名 `命令 子命令` */
interface SubcommandEntry {
  name: string
  description: string
  plugin: string
  args: HelpArguments
}

interface HelpEntry {
  name: string
  description: string
  plugin: string
  group: boolean
  args: HelpArguments
  /** 组命令里各插件加的单项 */
  items?: { name: string; description: string; plugin: string }[]
  /** 命令的子命令 */
  subcommands?: SubcommandEntry[]
  /** 只写命令名时执行的子命令（短名） */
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
  if (options.subcommand !== undefined) {
    // 和命令的帮助同一个形状：输出的是这一条，name 是全名
    const entry: HelpEntry = { ...describeSubcommand(options.subcommand), group: false }
    return options.json
      ? `${JSON.stringify({ commands: [entry] }, undefined, 2)}\n`
      : formatCommand(entry)
  }
  const commands =
    options.command === undefined
      ? [...registry.commands].map(([, command]) => command)
      : [options.command]
  const entries = commands.map((command) => describe(command))
  if (options.json) return `${JSON.stringify({ commands: entries }, undefined, 2)}\n`
  const [entry] = entries
  return entry === undefined || options.command === undefined
    ? formatOverview(entries)
    : formatCommand(entry)
}

function describe(command: RegisteredCommand): HelpEntry {
  const subcommands = Array.from(command.subcommands.values(), (subcommand) =>
    describeSubcommand(subcommand),
  )
  return {
    name: command.name,
    description: command.description,
    plugin: command.plugin,
    group: command.group,
    args: describeArguments(command),
    ...(subcommands.length > 0 && { subcommands }),
    ...(command.defaultSubcommand !== undefined && {
      defaultSubcommand: command.defaultSubcommand,
    }),
    ...(command.group && {
      items: Array.from(command.items.values(), ({ name, description, plugin }) => ({
        name,
        description,
        plugin,
      })),
    }),
  }
}

function describeSubcommand(subcommand: RegisteredSubcommand): SubcommandEntry {
  const { name, description, plugin } = subcommand
  return { name, description, plugin, args: describeArguments(subcommand) }
}

function describeArguments({ args }: { args: RegisteredCommand['args'] }): HelpArguments {
  return { options: args.options ?? {}, positionals: args.positionals ?? [] }
}

const GLOBAL_USAGE = Object.keys(GLOBAL_FLAGS)
  .filter((name) => name !== 'help')
  .map((name) => `[--${name}]`)
  .join(' ')

function formatOverview(entries: HelpEntry[]): string {
  const lines = [`用法：pnpm ruleo <命令> [参数] ${GLOBAL_USAGE}`, '', '命令：']
  for (const entry of entries) {
    lines.push(row(entry.name, `${entry.description}（${entry.plugin}）`))
    // 单项和子命令都缩进列在命令下面
    const children = [...(entry.items ?? []), ...(entry.subcommands ?? [])]
    for (const child of children) {
      lines.push(row(child.name, `${child.description}（${child.plugin}）`, 4))
    }
  }
  lines.push('', '全局参数：')
  for (const [name, { short, description }] of Object.entries(GLOBAL_FLAGS)) {
    lines.push(row(`${short === undefined ? '' : `-${short}, `}--${name}`, description))
  }
  const hasSubcommands = entries.some((entry) => entry.subcommands !== undefined)
  lines.push(
    '',
    hasSubcommands
      ? '运行 pnpm ruleo <命令> --help 查看命令的参数，pnpm ruleo <命令> <子命令> --help 查看子命令的。'
      : '运行 pnpm ruleo <命令> --help 查看命令的参数。',
  )
  return `${lines.join('\n')}\n`
}

function formatCommand(entry: HelpEntry): string {
  if (entry.subcommands !== undefined) return formatSubcommands(entry, entry.subcommands)
  const options = Object.entries(entry.args.options)
  const { positionals } = entry.args
  const usage = [
    `pnpm ruleo ${entry.name}`,
    ...(entry.group ? ['[单项...]'] : []),
    ...positionals.map((positional) =>
      positional.required === true ? placeholder(positional) : `[${placeholder(positional)}]`,
    ),
    ...options.map(([name, option]) => {
      const text = optionSyntax(name, option)
      return option.required === true ? text : `[${text}]`
    }),
    GLOBAL_USAGE,
  ]
  const lines = [`用法：${usage.join(' ')}`, '', `${entry.description}（${entry.plugin}）`]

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
  if (entry.items !== undefined) {
    lines.push('', '单项（不写就全部执行，写名字只执行写的那几个）：')
    for (const item of entry.items) {
      const shortName = item.name.slice(entry.name.length + 1)
      lines.push(row(shortName, `${item.description}（${item.plugin}）`))
    }
    if (entry.items.length === 0) lines.push('  还没有，插件在 items 里添加')
  }
  return `${lines.join('\n')}\n`
}

/** 带子命令的命令：自己没有参数，列出子命令 */
function formatSubcommands(entry: HelpEntry, subcommands: SubcommandEntry[]): string {
  const fallback = entry.defaultSubcommand
  const placeholder = fallback === undefined ? '<子命令>' : '[子命令]'
  const lines = [
    `用法：pnpm ruleo ${entry.name} ${placeholder} [参数] ${GLOBAL_USAGE}`,
    '',
    `${entry.description}（${entry.plugin}）`,
    '',
    fallback === undefined ? '子命令：' : `子命令（不写时执行 ${fallback}）：`,
  ]
  for (const subcommand of subcommands) {
    const shortName = subcommand.name.slice(entry.name.length + 1)
    lines.push(row(shortName, subcommand.description))
  }
  lines.push('', `运行 pnpm ruleo ${entry.name} <子命令> --help 查看子命令的参数。`)
  return `${lines.join('\n')}\n`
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

function row(name: string, description: string, indent = 2): string {
  const padding = Math.max(2, 22 - indent - displayWidth(name))
  return `${' '.repeat(indent)}${name}${' '.repeat(padding)}${description}`
}

/** 终端里占几列：中日韩文字和全角符号占两列，padEnd 按字符数算会对不齐 */
function displayWidth(text: string): number {
  let width = 0
  for (const character of text) width += (character.codePointAt(0) ?? 0) >= 0x2e_80 ? 2 : 1
  return width
}
