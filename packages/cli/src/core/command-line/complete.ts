/**
 * shell 补全：按下 Tab 时，补全脚本运行 `ruleo __complete <已经写的词…> <正在写的词>`，这里按注册表算出候选。
 * 只读声明，不加载任何 `run` 模块；和 `--help` 一样，项目插件的命令也补得出来。
 * 认命令名、子命令名和参数用的是解析命令行的同一套（split.ts、arguments.ts），两边不会对不上。
 *
 * 输出给补全脚本读，第一行是方式，后面每行一个候选（`值\t说明`，说明可以没有）：
 *
 *   words   补下面这些
 *   files   补文件路径：位置参数、不限取值的参数值，内核不知道该写什么
 *
 * 候选按正在写的词的前缀筛过。命令行写错了不报错，补不出来就什么都不给。
 */

import type { Declared } from './arguments.ts'
import type { GlobalFlags } from '../reserved.ts'
import type { OptionSpec } from '../../api/arguments.ts'
import type { Registry, ParentCommand } from '../registry/create.ts'

import { tokenize } from './arguments.ts'
import { GLOBAL_FLAGS } from '../reserved.ts'
import { defaultSubcommands } from './parse.ts'
import { takeGlobalFlags, splitSubcommand } from './split.ts'
import { lookupCommand, lookupSubcommand } from '../registry/create.ts'

interface Candidate {
  value: string
  description?: string
}

export interface Completion {
  mode: 'files' | 'words'
  candidates: Candidate[]
}

const NOTHING: Completion = { mode: 'words', candidates: [] }
const FILES: Completion = { mode: 'files', candidates: [] }

const GLOBAL_CANDIDATES: Candidate[] = Object.entries(GLOBAL_FLAGS).map(([name, flag]) => ({
  value: `--${name}`,
  description: flag.description,
}))

/** `words`：`ruleo` 后面的词，最后一个是光标所在、正在写的词（刚敲了空格时是空字符串） */
export function complete(words: string[], registry: Registry): Completion {
  const current = words.at(-1) ?? ''
  const [name, ...rest] = takeGlobalFlags(words.slice(0, -1)).rest
  if (name === undefined) {
    const commands = Array.from(registry.commands.values(), (command) => ({
      value: command.name,
      description: command.description,
    }))
    return filter(current.startsWith('-') ? GLOBAL_CANDIDATES : commands, current)
  }
  // 已经写了的命令名、子命令名可以是别名；候选只给名字，列表不会因为别名变长
  const command = lookupCommand(registry, name)
  if (command === undefined) return NOTHING
  try {
    // 原样转发的命令：参数是别的工具的，不知道它认什么，只补文件
    if (command.subcommands === undefined) {
      return command.passthrough === undefined ? completeArguments(command, rest, current) : FILES
    }
    return command.multiple
      ? completeMultiple(command, rest, current)
      : completeSubcommand(command, rest, current)
  } catch {
    // 分词只在全局参数带了值（`--json=1`）时报错：命令行写错了，不补
    return NOTHING
  }
}

/** 每次只执行一条的：子命令名紧跟在命令名后面（中间只能有全局参数），没写时按默认的那条 */
function completeSubcommand(command: ParentCommand, rest: string[], current: string): Completion {
  const { subcommand: name, rest: after } = splitSubcommand(rest)
  if (name !== undefined) {
    const subcommand = lookupSubcommand(command, name)
    return subcommand === undefined ? NOTHING : completeArguments(subcommand, after, current)
  }
  // 正在写的就是子命令名
  if (after.length === 0 && !current.startsWith('-')) {
    return filter(subcommandCandidates(command, []), current)
  }
  const [fallback] = defaultSubcommands(command)
  return completeArguments(fallback ?? { name: command.name, args: {} }, after, current)
}

/** 一次可以执行几条的：子命令名写在参数前后都行，参数是几条共用的那份 */
function completeMultiple(command: ParentCommand, rest: string[], current: string): Completion {
  const walked = walk(command, rest)
  if (walked.isEscaped) return NOTHING
  if (walked.value !== undefined) return completeValue(walked.value, current)
  if (current.startsWith('-')) return completeOptions(command, walked, current)
  return filter(subcommandCandidates(command, walked.words), current)
}

function completeArguments(declared: Declared, rest: string[], current: string): Completion {
  const walked = walk(declared, rest)
  if (walked.value !== undefined) return completeValue(walked.value, current)
  if (!walked.isEscaped && current.startsWith('-'))
    return completeOptions(declared, walked, current)
  const positionals = declared.args.positionals ?? []
  const hasRoom = walked.words.length < positionals.length || positionals.at(-1)?.variadic === true
  return hasRoom ? FILES : NOTHING
}

interface Walked {
  /** 已经写了的位置参数（或 `multiple` 的命令里的子命令名） */
  words: string[]
  /** 正在写的词是这个参数的值（参数名单独写在前一个词里） */
  value: OptionSpec | undefined
  /** 已经写了 `--`：后面都是位置参数 */
  isEscaped: boolean
  /** 已经写了的参数（声明里的名字，`--no-x` 和简写都算） */
  used: Set<string>
  /** 已经写了的全局参数 */
  flags: GlobalFlags
}

/** 已经写了的词按声明分词：哪些是位置参数，最后一个词是不是还在等值的参数名 */
function walk(declared: Declared, rest: string[]): Walked {
  const { words, options, flags } = tokenize(declared, rest)
  const last = options.at(-1)
  const isLastWord = last?.index === rest.length - 1 && last.value === undefined
  const option = isLastWord ? declared.args.options?.[last.name] : undefined
  return {
    words: words.map((word) => word.value),
    value: option?.type === 'boolean' ? undefined : option,
    isEscaped: rest.includes('--'),
    used: new Set(options.map((token) => token.name)),
    flags,
  }
}

/** 参数的值：限定了取值的补那几个，数字不补，其余的当成文件路径 */
function completeValue(option: OptionSpec, current: string): Completion {
  if (option.choices !== undefined) {
    return filter(
      option.choices.map((value) => ({ value })),
      current,
    )
  }
  return option.type === 'number' ? NOTHING : FILES
}

function completeOptions(declared: Declared, { used, flags }: Walked, current: string): Completion {
  const options = declared.args.options ?? {}
  // `--name=值`：补值，候选带着 `--name=` 这个前缀，shell 才能整个词替换
  const equals = current.indexOf('=')
  if (equals !== -1 && current.startsWith('--')) {
    const option = options[current.slice(2, equals)]
    if (option?.choices === undefined) return NOTHING
    const prefix = current.slice(0, equals + 1)
    return filter(
      option.choices.map((value) => ({ value: `${prefix}${value}` })),
      current,
    )
  }
  const candidates: Candidate[] = []
  for (const [name, option] of Object.entries(options)) {
    if (used.has(name) && option.multiple !== true) continue
    candidates.push({ value: `--${name}`, description: option.description })
    // `--no-x` 只在开始写 `--no-` 时给：每个开关都列两遍太长
    if (option.type === 'boolean' && current.startsWith('--no-')) {
      candidates.push({ value: `--no-${name}`, description: option.description })
    }
  }
  const writtenFlags = new Set(
    Object.entries(flags)
      .filter(([, isWritten]) => isWritten)
      .map(([name]) => `--${name}`),
  )
  const globals = GLOBAL_CANDIDATES.filter(({ value }) => !writtenFlags.has(value))
  return filter([...candidates, ...globals], current)
}

/** `written`：已经写了的不再给，写的是别名也算 */
function subcommandCandidates(command: ParentCommand, written: string[]): Candidate[] {
  const writtenNames = new Set(
    written.map((word) => lookupSubcommand(command, word)?.shortName ?? word),
  )
  return Array.from(command.subcommands.values(), (subcommand) => ({
    value: subcommand.shortName,
    description: subcommand.description,
  })).filter(({ value }) => !writtenNames.has(value))
}

function filter(candidates: Candidate[], current: string): Completion {
  return {
    mode: 'words',
    candidates: candidates.filter((each) => each.value.startsWith(current)),
  }
}

/** 给补全脚本读的文字：说明里的换行和制表符换成空格，一个候选只占一行 */
export function formatCompletion({ mode, candidates }: Completion): string {
  const lines = candidates.map(({ value, description }) =>
    description === undefined ? value : `${value}\t${description.replaceAll(/\s+/gu, ' ')}`,
  )
  return `${[mode, ...lines].join('\n')}\n`
}
