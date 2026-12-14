/**
 * argv → Invocation（执行哪个命令的哪些单项、带什么参数）。只解析，不执行：插件的 `run` 由 run 阶段加载。
 *
 * 分三步：split.ts 找出命令名，arguments.ts 按命令的声明分词和校验，最后在这里选出组命令要跑的单项。
 */

import type { GlobalFlags } from '../reserved.ts'
import type { ArgumentValues } from '../../api/arguments.ts'
import type { Registry, RegisteredItem, RegisteredCommand } from '../registry/create.ts'

import { split } from './split.ts'
import { cliError } from '../errors.ts'
import { suggestion } from './suggest.ts'
import { tokenize, readOptions, readPositionals } from './arguments.ts'

export type Invocation =
  /** 没写命令或写了 `--help`：只看帮助，`command` 是要看哪个命令 */
  | { kind: 'help'; command: RegisteredCommand | undefined; flags: GlobalFlags }
  | {
      kind: 'run'
      command: RegisteredCommand
      /** 组命令要跑的单项；普通命令是 undefined */
      items: RegisteredItem[] | undefined
      args: ArgumentValues
      flags: GlobalFlags
    }

export function parseCommandLine(argv: string[], registry: Registry): Invocation {
  const { flags: leading, command: name, rest } = split(argv)
  if (name === undefined) return { kind: 'help', command: undefined, flags: leading }

  const command = registry.commands.get(name)
  if (command === undefined) {
    throw cliError(
      'UNKNOWN_COMMAND',
      `没有 ${name} 这个命令${suggestion(name, registry.commands.keys())}：运行 pnpm ruleo --help 查看所有命令。`,
    )
  }
  const tokens = tokenize(command, rest)
  const flags = mergeFlags(leading, tokens.flags)
  // 看帮助时不校验：多半就是因为参数不会写才来看的
  if (flags.help) return { kind: 'help', command, flags }

  const options = readOptions(command, tokens.options)
  if (command.group) {
    return { kind: 'run', command, items: selectItems(command, tokens.words), args: options, flags }
  }
  const values = { ...options, ...readPositionals(command, tokens.words) }
  return { kind: 'run', command, items: undefined, args: values, flags }
}

function mergeFlags(leading: GlobalFlags, trailing: GlobalFlags): GlobalFlags {
  return {
    help: leading.help || trailing.help,
    json: leading.json || trailing.json,
    patch: leading.patch || trailing.patch,
    debug: leading.debug || trailing.debug,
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
