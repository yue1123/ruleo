/**
 * argv → Invocation（执行哪个命令的哪条子命令或哪些单项、带什么参数）。只解析，不执行：插件的 `run` 由 run 阶段加载。
 *
 * 分三步：split.ts 找出命令名（带子命令的再找出子命令名），arguments.ts 按命令或子命令的声明分词和校验，
 * 最后在这里选出组命令要跑的单项。
 */

import type { GlobalFlags } from '../reserved.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type {
  Registry,
  RegisteredItem,
  RegisteredCommand,
  RegisteredSubcommand,
} from '../registry/create.ts'

import { cliError } from '../errors.ts'
import { suggestion } from './suggest.ts'
import { split, splitSubcommand } from './split.ts'
import { tokenize, readOptions, readPositionals } from './arguments.ts'

export type Invocation =
  /**
   * 没写命令或写了 `--help`：只看帮助，`command` 是要看哪个命令；
   * 写了子命令名时 `subcommand` 是那条子命令，只看它的参数
   */
  | {
      kind: 'help'
      command: RegisteredCommand | undefined
      subcommand: RegisteredSubcommand | undefined
      flags: GlobalFlags
    }
  | {
      kind: 'run'
      command: RegisteredCommand
      /** 要执行的子命令（写了的，或者默认的）；命令没有子命令时是 undefined */
      subcommand: RegisteredSubcommand | undefined
      /** 组命令要跑的单项；不是组命令时是 undefined */
      items: RegisteredItem[] | undefined
      args: ArgumentValues
      flags: GlobalFlags
    }

export function parseCommandLine(argv: string[], registry: Registry): Invocation {
  const { flags: leading, command: name, rest } = split(argv)
  if (name === undefined) {
    return { kind: 'help', command: undefined, subcommand: undefined, flags: leading }
  }

  const command = registry.commands.get(name)
  if (command === undefined) {
    throw cliError(
      'UNKNOWN_COMMAND',
      `没有 ${name} 这个命令${suggestion(name, registry.commands.keys())}：运行 pnpm ruleo --help 查看所有命令。`,
    )
  }
  if (command.subcommands.size > 0) return parseSubcommand(command, rest, leading)

  const tokens = tokenize(command, rest)
  const flags = mergeFlags(leading, tokens.flags)
  // 看帮助时不校验：多半就是因为参数不会写才来看的
  if (flags.help) return { kind: 'help', command, subcommand: undefined, flags }

  const options = readOptions(command, tokens.options)
  const base = { kind: 'run', command, subcommand: undefined, flags } as const
  if (command.group) {
    return { ...base, items: selectItems(command, tokens.words), args: options }
  }
  const values = { ...options, ...readPositionals(command, tokens.words) }
  return { ...base, items: undefined, args: values }
}

/** 带子命令的命令：参数按子命令自己的声明解析，别的子命令的参数不认 */
function parseSubcommand(
  command: RegisteredCommand,
  words: string[],
  leading: GlobalFlags,
): Invocation {
  const { flags: between, subcommand: name, rest } = splitSubcommand(words)
  const written = name === undefined ? undefined : findSubcommand(command, name)
  const fallback =
    command.defaultSubcommand === undefined
      ? undefined
      : command.subcommands.get(command.defaultSubcommand)
  const subcommand = written ?? fallback
  const tokens = tokenize(subcommand ?? command, rest)
  const flags = mergeFlags(leading, between, tokens.flags)
  // 没写子命令名时看的是整条命令的帮助：列出有哪些子命令
  if (flags.help) return { kind: 'help', command, subcommand: written, flags }
  if (subcommand === undefined) throw missingSubcommand(command, rest)

  const siblings = [...command.subcommands]
    .map(([, other]) => other)
    .filter((other) => other !== subcommand)
  const values = {
    ...readOptions(subcommand, tokens.options, siblings),
    ...readPositionals(subcommand, tokens.words),
  }
  return { kind: 'run', command, subcommand, items: undefined, args: values, flags }
}

function findSubcommand(command: RegisteredCommand, name: string): RegisteredSubcommand {
  const subcommand = command.subcommands.get(name)
  if (subcommand !== undefined) return subcommand
  throw cliError(
    'UNKNOWN_SUBCOMMAND',
    `${command.name} 没有 ${name} 这个子命令${suggestion(name, command.subcommands.keys())}：可以写 ${subcommandList(command)}，运行 pnpm ruleo ${command.name} --help 查看各自做什么。`,
  )
}

/** 没写子命令、也没有默认的子命令 */
function missingSubcommand(command: RegisteredCommand, rest: string[]): Error {
  const [first] = rest
  const usage = `pnpm ruleo ${command.name} <子命令>`
  return cliError(
    'MISSING_SUBCOMMAND',
    first === undefined
      ? `${command.name} 后面要写子命令：${usage}，可以写 ${subcommandList(command)}；运行 pnpm ruleo ${command.name} --help 查看各自做什么。`
      : `子命令名要紧跟在 ${command.name} 后面：${usage} ${first}，可以写 ${subcommandList(command)}。`,
  )
}

function subcommandList(command: RegisteredCommand): string {
  return [...command.subcommands].map(([name]) => name).join('、')
}

function mergeFlags(...sources: GlobalFlags[]): GlobalFlags {
  return {
    help: sources.some((flags) => flags.help),
    json: sources.some((flags) => flags.json),
    patch: sources.some((flags) => flags.patch),
    debug: sources.some((flags) => flags.debug),
  }
}

/** 组命令的位置参数是单项的名字：不写就跑全部，写了只跑写的那几个（短名或全名都行） */
function selectItems(command: RegisteredCommand, words: string[]): RegisteredItem[] {
  if (words.length === 0) return [...command.items].map(([, item]) => item)
  const selected = new Set<RegisteredItem>()
  for (const word of words) {
    const shortName = word.startsWith(`${command.name}.`)
      ? word.slice(command.name.length + 1)
      : word
    const item = command.items.get(shortName)
    if (item === undefined) {
      throw cliError(
        'UNKNOWN_ITEM',
        `${command.name} 里没有 ${word} 这个单项${suggestion(shortName, command.items.keys())}：运行 pnpm ruleo ${command.name} --help 查看所有单项。`,
      )
    }
    selected.add(item)
  }
  return [...selected]
}
