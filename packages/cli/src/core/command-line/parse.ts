/**
 * argv → Invocation（执行哪几条、带什么参数）。只解析，不执行：插件的 `run` 由 run 阶段加载。
 *
 * 分三步：split.ts 找出命令名，这里选出子命令，arguments.ts 按声明分词和校验。
 * 两种带子命令的命令只在「名字写在哪、按谁的声明解析」上不同（locate），选出来以后的步骤都一样。
 */

import type { GlobalFlags } from '../reserved.ts'
import type { Tokens, Declared } from './arguments.ts'
import type { OptionSpec, ArgumentValues } from '../../api/arguments.ts'
import type {
  Registry,
  Runnable,
  PlainCommand,
  ParentCommand,
  RegisteredCommand,
  RegisteredSubcommand,
} from '../registry/create.ts'

import { cliError } from '../errors.ts'
import { suggestion } from '../../api/suggest.ts'
import { split, splitSubcommand } from './split.ts'
import { ruleoCommand } from '../../api/ruleo-command.ts'
import { lookupCommand, lookupSubcommand } from '../registry/create.ts'
import { tokenize, hasOption, readOptions, unknownOption, readPositionals } from './arguments.ts'

export type Invocation =
  /**
   * 没写命令或写了 `--help`：只看帮助，`command` 是要看哪个命令；
   * 只写了一条子命令时 `subcommand` 是那一条，只看它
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
      /**
       * 要执行的：普通命令自己，或选中的子命令（写了的，或者默认的）。
       * 只有 `multiple` 的命令可以有几条，还没有子命令时是空的
       */
      selected: Runnable[]
      args: ArgumentValues
      flags: GlobalFlags
    }

export function parseCommandLine(argv: string[], registry: Registry): Invocation {
  const { flags: leading, command: name, rest } = split(argv)
  if (name === undefined) {
    return { kind: 'help', command: undefined, subcommand: undefined, flags: leading }
  }

  const command = lookupCommand(registry, name)
  if (command === undefined) {
    throw cliError(
      'UNKNOWN_COMMAND',
      `没有 ${name} 这个命令${suggestion(name, registry.commands.keys())}：运行 ${ruleoCommand()} --help 查看所有命令。`,
    )
  }
  if (command.subcommands !== undefined) {
    const words = argv.slice(0, argv.length - rest.length - 1)
    return parseSubcommands(command, { flags: leading, words }, rest)
  }

  if (command.passthrough !== undefined)
    return passThrough(command, command.passthrough, leading, rest)
  const tokens = tokenize(command, rest)
  const flags = mergeFlags(leading, tokens.flags)
  // 看帮助时不校验：多半就是因为参数不会写才来看的
  if (flags.help) return { kind: 'help', command, subcommand: undefined, flags }
  const values = {
    ...readOptions(command, tokens.options),
    ...readPositionals(command, tokens.words),
  }
  return { kind: 'run', command, selected: [command], args: values, flags }
}

/**
 * 原样交给 run 的命令：命令名后面的词一个也不解析（`--help`、`--json` 是给被转发的工具的），
 * 全部放进它唯一的位置参数。全局参数只认写在命令名前面的
 */
function passThrough(
  command: PlainCommand,
  positional: string,
  flags: GlobalFlags,
  rest: string[],
): Invocation {
  if (flags.help) return { kind: 'help', command, subcommand: undefined, flags }
  // ruleo 的输出套不住别的工具的输出：--json 要交给那个工具，--patch 给不出
  if (flags.patch) {
    throw cliError(
      'PASSTHROUGH_GLOBAL_FLAG',
      `去掉 --patch：${command.name} 把参数原样转给别的工具，ruleo 给不出改法。`,
    )
  }
  if (flags.json) {
    const end = rest.includes('--') ? rest.indexOf('--') : rest.length
    const fixed = [command.name, ...rest.slice(0, end), '--json', ...rest.slice(end)]
    throw cliError(
      'PASSTHROUGH_GLOBAL_FLAG',
      `把 --json 写到 ${command.name} 后面：${ruleoCommand()} ${fixed.map((word) => quote(word)).join(' ')}。写在前面的是 ruleo 自己的参数，转不给 ${command.name} 调用的工具。`,
    )
  }
  return { kind: 'run', command, selected: [command], args: { [positional]: rest }, flags }
}

/** 写在命令名前面的：全局参数，以及原来的写法（报错里给出改好的命令时用） */
interface Leading {
  flags: GlobalFlags
  words: string[]
}

function parseSubcommands(command: ParentCommand, leading: Leading, rest: string[]): Invocation {
  const { names, declared, tokens } = locate(command, rest)
  const flags = mergeFlags(leading.flags, tokens.flags)
  if (flags.help) {
    // 没写子命令名、或写了几个时，看的是整条命令的帮助：列出有哪些子命令
    // 参数名写错时，它的值会落进 names（multiple 的命令）：看帮助不校验参数，也就不拿这个值报错
    const isReliable = tokens.options.every(
      (token) => declared !== undefined && hasOption(declared, token),
    )
    const [first, ...others] = names
      .filter((name) => isReliable || lookupSubcommand(command, name) !== undefined)
      .map((name) => findSubcommand(command, name))
    return { kind: 'help', command, subcommand: others.length === 0 ? first : undefined, flags }
  }
  if (!command.multiple && names.length === 0) rejectMisplaced(command, leading, rest)
  if (declared === undefined) throw missingSubcommand(command)

  // 先查参数再认名字：multiple 的命令里参数名写错时，它的值会落进 names
  const values = {
    ...readOptions(declared, tokens.options, subcommandsOf(command)),
    ...readPositionals(declared, tokens.words),
  }
  const selected = new Set(names.map((name) => findSubcommand(command, name)))
  return {
    kind: 'run',
    command,
    selected: selected.size > 0 ? [...selected] : defaultSubcommands(command),
    args: values,
    flags,
  }
}

interface Located {
  /** 写了哪些子命令名；没写时是空的 */
  names: string[]
  /** 参数按谁的声明解析；没写子命令名、也没有默认的那一条时是 undefined */
  declared: Declared | undefined
  tokens: Tokens
}

/** 找出子命令名，并按对应的声明分词。两种带子命令的命令只在这里不同 */
function locate(command: ParentCommand, rest: string[]): Located {
  if (command.multiple) {
    // 几条共用命令的参数：不用先知道选了谁就能分词，名字写在参数前后都行
    const tokens = tokenize(command, rest)
    return {
      names: tokens.words.map((word) => word.value),
      declared: command,
      tokens: { ...tokens, words: [] },
    }
  }
  // 每条有自己的参数：要先知道是哪条才能分词，所以名字要紧跟在命令名后面
  const { flags, subcommand: name, rest: after } = splitSubcommand(rest)
  const declared =
    name === undefined ? defaultSubcommands(command)[0] : findSubcommand(command, name)
  const tokens = tokenize(declared ?? { name: command.name, args: {} }, after)
  return {
    names: name === undefined ? [] : [name],
    declared,
    tokens: { ...tokens, flags: mergeFlags(flags, tokens.flags) },
  }
}

function subcommandsOf(command: ParentCommand): RegisteredSubcommand[] {
  return [...command.subcommands].map(([, subcommand]) => subcommand)
}

/** 不写子命令名时执行哪几条；空的是要求写（或者还没有子命令） */
export function defaultSubcommands(command: ParentCommand): RegisteredSubcommand[] {
  if (command.multiple) return subcommandsOf(command)
  const fallback =
    command.defaultSubcommand === undefined
      ? undefined
      : command.subcommands.get(command.defaultSubcommand)
  return fallback === undefined ? [] : [fallback]
}

/**
 * 命令名后面先写了参数，再写子命令名：报错里给出改好的命令。不查的话，名字会被当成默认那条的位置参数，
 * 报的是「默认那条不接受这个位置参数」。
 * 分词用全部子命令的参数，才分得出哪个词是参数的值；名字或简写相同的以默认那条为准，它合法的写法不会报错。
 * 参数名写错时先报它：给出的命令照着敲还是错，而且后面那个词可能本来就是它的值。
 */
function rejectMisplaced(command: ParentCommand, leading: Leading, rest: string[]): void {
  const siblings = subcommandsOf(command)
  const options: Record<string, OptionSpec> = {}
  const shorts = new Set<string>()
  const declarations = [...defaultSubcommands(command), ...siblings]
  for (const { args } of declarations) {
    const entries = Object.entries(args.options ?? {})
    for (const [name, option] of entries) {
      if (Object.hasOwn(options, name)) continue
      const { short, ...withoutShort } = option
      options[name] = short !== undefined && shorts.has(short) ? withoutShort : option
      if (short !== undefined) shorts.add(short)
    }
  }
  const { words, options: written } = tokenize({ name: command.name, args: { options } }, rest)
  const misplaced = words.find(
    (word) => !word.isEscaped && lookupSubcommand(command, word.value) !== undefined,
  )
  if (misplaced === undefined) return
  const unknown = written.find((token) => siblings.every((sibling) => !hasOption(sibling, token)))
  if (unknown !== undefined) {
    throw unknownOption(findSubcommand(command, misplaced.value), unknown, siblings)
  }
  const others = rest.filter((_, index) => index !== misplaced.index)
  const fixed = [...leading.words, command.name, misplaced.value, ...others]
    .map((word) => quote(word))
    .join(' ')
  throw cliError(
    'OPTION_BEFORE_SUBCOMMAND',
    `把子命令名 ${misplaced.value} 挪到 ${command.name} 后面、参数前面：${ruleoCommand()} ${fixed}。`,
  )
}

/** 照着敲能用：有空格、引号这类字符的词加上单引号 */
function quote(word: string): string {
  return /^[\w%+,./:=@-]+$/u.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`
}

function findSubcommand(command: ParentCommand, name: string): RegisteredSubcommand {
  const subcommand = lookupSubcommand(command, name)
  if (subcommand !== undefined) return subcommand
  const names = subcommandsOf(command).map((each) => each.shortName)
  const available = names.length === 0 ? '' : `可以写 ${names.join('、')}，`
  throw cliError(
    'UNKNOWN_SUBCOMMAND',
    `${command.name} 没有 ${name} 这个子命令${suggestion(name, names)}：${available}运行 ${ruleoCommand()} ${command.name} --help 查看各自做什么。`,
  )
}

/** 没写子命令、也没有默认的子命令 */
function missingSubcommand(command: ParentCommand): Error {
  const names = subcommandsOf(command)
    .map((each) => each.shortName)
    .join('、')
  return cliError(
    'MISSING_SUBCOMMAND',
    `${command.name} 后面要写子命令：${ruleoCommand()} ${command.name} <子命令>，可以写 ${names}；运行 ${ruleoCommand()} ${command.name} --help 查看各自做什么。`,
  )
}

function mergeFlags(...sources: GlobalFlags[]): GlobalFlags {
  return {
    help: sources.some((flags) => flags.help),
    json: sources.some((flags) => flags.json),
    patch: sources.some((flags) => flags.patch),
    debug: sources.some((flags) => flags.debug),
  }
}
