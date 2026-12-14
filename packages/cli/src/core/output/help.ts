/** `--help`：只读注册表里的声明，不加载任何 `run` 模块；`--json` 时输出结构化的命令列表 */

import type { OptionSpec, PositionalSpec } from '../../api/arguments.ts'
import type { Registry, RegisteredCommand } from '../registry/create.ts'

import { GLOBAL_FLAGS } from '../reserved.ts'
import { placeholder, optionSyntax } from '../usage.ts'

interface HelpEntry {
  name: string
  description: string
  plugin: string
  group: boolean
  args: { options: Record<string, OptionSpec>; positionals: readonly PositionalSpec[] }
  /** 组命令里各插件加的单项 */
  items?: { name: string; description: string; plugin: string }[]
}

/** 不写 command 时输出命令概览 */
export function renderHelp(
  registry: Registry,
  options: { command: RegisteredCommand | undefined; json: boolean },
): string {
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
  return {
    name: command.name,
    description: command.description,
    plugin: command.plugin,
    group: command.group,
    args: {
      options: command.args.options ?? {},
      positionals: command.args.positionals ?? [],
    },
    ...(command.group && {
      items: Array.from(command.items.values(), ({ name, description, plugin }) => ({
        name,
        description,
        plugin,
      })),
    }),
  }
}

const GLOBAL_USAGE = Object.keys(GLOBAL_FLAGS)
  .filter((name) => name !== 'help')
  .map((name) => `[--${name}]`)
  .join(' ')

function formatOverview(entries: HelpEntry[]): string {
  const lines = [`用法：pnpm ruleo <命令> [参数] ${GLOBAL_USAGE}`, '', '命令：']
  for (const entry of entries) {
    lines.push(row(entry.name, `${entry.description}（${entry.plugin}）`))
    const items = entry.items ?? []
    for (const item of items) {
      lines.push(row(item.name, `${item.description}（${item.plugin}）`, 4))
    }
  }
  lines.push('', '全局参数：')
  for (const [name, { short, description }] of Object.entries(GLOBAL_FLAGS)) {
    lines.push(row(`${short === undefined ? '' : `-${short}, `}--${name}`, description))
  }
  lines.push('', '运行 pnpm ruleo <命令> --help 查看命令的参数。')
  return `${lines.join('\n')}\n`
}

function formatCommand(entry: HelpEntry): string {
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
