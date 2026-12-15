/**
 * 第二步：按命令（或子命令）声明的 `args` 解析命令名后面的部分。
 *
 * `node:util` 的 `parseArgs` 只用来分词（非 strict、要 tokens）：哪个词是参数、带不带值、
 * `--no-x`、`-abc`、`--` 都由它认。校验自己做：必填、choices、数字、位置参数个数本来就得自己查，
 * 合成一遍后每种错都有稳定的 code 和写明改法的报错，也不依赖 Node 报错的文字。
 */

import type { ParseArgsOptionsConfig } from 'node:util'

import { parseArgs } from 'node:util'

import type { GlobalFlags } from '../reserved.ts'
import type { RegisteredCommand } from '../registry/create.ts'
import type {
  OptionSpec,
  ArgumentValue,
  ArgumentValues,
  PositionalSpec,
} from '../../api/arguments.ts'

import { noFlags } from './split.ts'
import { cliError } from '../errors.ts'
import { suggestion } from './suggest.ts'
import { placeholder, optionSyntax } from '../usage.ts'
import { GLOBAL_FLAGS, isGlobalFlag } from '../reserved.ts'

/** parseArgs 给出的一个参数词 */
interface OptionToken {
  /** 声明里的名字；`--no-x` 和简写都已经换成 `x` */
  name: string
  /** 命令行上的原样写法，如 `--no-x`、`-v` */
  rawName: string
  value: string | undefined
  /** 值是用 `=` 连着写的 */
  inlineValue: boolean | undefined
}

/** 不带 `-` 的词，或 `--` 之后的词 */
interface WordToken {
  value: string
  /** 是传给 tokenize 的第几个词 */
  index: number
  /** 写在 `--` 之后：使用者写明了它不是参数，也不是子命令名 */
  isEscaped: boolean
}

export interface Tokens {
  /** 写在命令名后面的全局参数 */
  flags: GlobalFlags
  options: OptionToken[]
  /** 按出现顺序 */
  words: WordToken[]
}

/** 按谁的声明解析：命令或子命令。`name` 写进报错里的用法（`pnpm ruleo <name> --help`） */
export type Declared = Pick<RegisteredCommand, 'args' | 'name'>

/** 全局参数也声明给 parseArgs：它才知道 `-h` 是 `--help`、这些参数不带值 */
const GLOBAL_OPTIONS: ParseArgsOptionsConfig = Object.fromEntries(
  Object.entries(GLOBAL_FLAGS).map(([name, { short }]) => [
    name,
    { type: 'boolean', ...(short !== undefined && { short }) },
  ]),
)

/** 分词，不校验：只看帮助时命令行里别的地方写错了也不报 */
export function tokenize(command: Declared, rest: string[]): Tokens {
  const declared = Object.entries(command.args.options ?? {}).map(([name, option]) => [
    name,
    {
      // 数字先按字符串收下，校验时再转
      type: option.type === 'boolean' ? 'boolean' : 'string',
      ...(option.short !== undefined && { short: option.short }),
      ...(option.multiple === true && { multiple: true }),
    },
  ])
  const { tokens } = parseArgs({
    args: rest,
    options: { ...GLOBAL_OPTIONS, ...(Object.fromEntries(declared) as ParseArgsOptionsConfig) },
    strict: false,
    allowPositionals: true,
    allowNegative: true,
    tokens: true,
  })

  const result: Tokens = { flags: noFlags(), options: [], words: [] }
  let isEscaped = false
  for (const token of tokens) {
    if (token.kind === 'option-terminator') {
      isEscaped = true
    } else if (token.kind === 'positional') {
      result.words.push({ value: token.value, index: token.index, isEscaped })
    } else if (!isGlobalFlag(token.name)) {
      result.options.push(token)
    } else if (token.value === undefined) {
      result.flags[token.name] = !isNegated(token)
    } else {
      throw switchWithValue(command, token)
    }
  }
  return result
}

/**
 * 参数的值，键是声明的名字；没写的参数是 undefined，可以写多次的是空数组。
 * `siblings` 是同一条命令的全部子命令：写了别的子命令的参数时，报错里说是谁的
 */
export function readOptions(
  command: Declared,
  tokens: OptionToken[],
  siblings: Declared[] = [],
): ArgumentValues {
  const declared = command.args.options ?? {}
  const values: ArgumentValues = {}
  for (const token of tokens) {
    const option = declared[token.name]
    if (option === undefined) {
      const names = [...Object.keys(declared), ...Object.keys(GLOBAL_FLAGS)]
      const owner = siblings.find((sibling) => hasOption(sibling, token))
      const hint =
        owner === undefined
          ? suggestion(token.name, names, (name) => `--${name}`)
          : `（它是 ${owner.name} 的参数）`
      throw cliError(
        'UNKNOWN_OPTION',
        `${command.name} 没有 ${token.rawName} 这个参数${hint}：${seeHelp(command)}`,
      )
    }
    if (option.type === 'boolean') {
      if (token.value !== undefined) throw switchWithValue(command, token)
      values[token.name] = !isNegated(token)
      continue
    }
    const value = readValue(command, token, option)
    const existing = values[token.name]
    values[token.name] =
      option.multiple === true
        ? ([...(Array.isArray(existing) ? existing : []), value] as ArgumentValue)
        : value
  }

  for (const [name, option] of Object.entries(declared)) {
    if (values[name] !== undefined) continue
    if (option.multiple === true) values[name] = []
    else if (option.default !== undefined) values[name] = option.default
    else if (option.required === true) {
      throw cliError(
        'MISSING_OPTION',
        `缺少参数 --${name}：${optionUsage(command, name, option)}。`,
      )
    }
  }
  return values
}

function readValue(command: Declared, token: OptionToken, option: OptionSpec): number | string {
  const { name, value } = token
  const usage = optionUsage(command, name, option)
  if (isNegated(token)) {
    throw cliError(
      'UNKNOWN_OPTION',
      `参数 --${name} 不是开关，不能写成 ${token.rawName}：${usage}。`,
    )
  }
  // 非 strict 的 parseArgs 会把下一个词当成值收下，哪怕它是另一个参数：没用 = 连着写的都不算值
  const isMissing =
    value === undefined ||
    (token.inlineValue !== true && isOptionLike(value) && !isNumeric(option, value))
  if (isMissing) {
    throw cliError(
      'MISSING_VALUE',
      `参数 --${name} 后面要写值：${usage}；值以 - 开头时写成 --${name}=值。`,
    )
  }
  if (option.type === 'number') {
    if (!isNumeric(option, value)) {
      throw cliError('INVALID_NUMBER', `参数 --${name} 要写数字，现在是「${value}」：${usage}。`)
    }
    return Number(value)
  }
  if (option.choices !== undefined && !option.choices.includes(value)) {
    throw cliError(
      'INVALID_CHOICE',
      `参数 --${name} 只能是 ${option.choices.join('、')}，现在是「${value}」${suggestion(value, option.choices)}：${usage}。`,
    )
  }
  return value
}

/** 位置参数按声明的顺序取值；少了必填的、多出来的都报错 */
export function readPositionals(command: Declared, tokens: WordToken[]): ArgumentValues {
  const words = tokens.map((token) => token.value)
  const declared = command.args.positionals ?? []
  const values: ArgumentValues = {}
  let used = 0
  for (const positional of declared) {
    const taken = positional.variadic === true ? words.slice(used) : words.slice(used, used + 1)
    used += taken.length
    if (taken.length === 0 && positional.required === true) {
      throw cliError(
        'MISSING_ARGUMENT',
        `缺少位置参数 ${placeholder(positional)}：pnpm ruleo ${command.name} ${requiredPositionals(declared)}（${positional.description}）。`,
      )
    }
    values[positional.name] = positional.variadic === true ? taken : taken[0]
  }
  const extra = words[used]
  if (extra !== undefined) {
    throw cliError(
      'UNEXPECTED_ARGUMENT',
      declared.length === 0
        ? `${command.name} 不接受「${extra}」这样的位置参数：参数都写成 --名字 值，${seeHelp(command)}`
        : `${command.name} 只接受 ${String(declared.length)} 个位置参数，多了「${extra}」：${seeHelp(command)}`,
    )
  }
  return values
}

/** 必填的位置参数全部写出来：只写缺的那一个，照着敲会少写前面的 */
function requiredPositionals(declared: readonly PositionalSpec[]): string {
  return declared
    .filter((positional) => positional.required === true)
    .map((positional) => placeholder(positional))
    .join(' ')
}

/** 这条（别的）子命令声明了这个参数：按名字或简写认 */
function hasOption(command: Declared, token: OptionToken): boolean {
  return Object.entries(command.args.options ?? {}).some(
    ([name, option]) =>
      name === token.name || (option.short !== undefined && token.rawName === `-${option.short}`),
  )
}

function switchWithValue(command: Declared, token: OptionToken): Error {
  return cliError(
    'UNEXPECTED_VALUE',
    `参数 ${token.rawName} 是开关，不带值：直接写 ${token.rawName}，${seeHelp(command)}`,
  )
}

/** parseArgs 把 `--no-x` 报成名字 `x`，只能从原样写法里看出来 */
function isNegated(token: OptionToken): boolean {
  return token.rawName === `--no-${token.name}`
}

/** 单独一个 `-`（常用来指标准输入）是值，不是参数 */
function isOptionLike(value: string): boolean {
  return value.startsWith('-') && value !== '-'
}

function isNumeric(option: OptionSpec, value: string): boolean {
  return option.type === 'number' && value.trim() !== '' && Number.isFinite(Number(value))
}

function seeHelp(command: Declared): string {
  return `运行 pnpm ruleo ${command.name} --help 查看用法。`
}

/** 一个参数的写法，如 `pnpm ruleo deploy --env <值>（部署到哪个环境）` */
function optionUsage(command: Declared, name: string, option: OptionSpec): string {
  return `pnpm ruleo ${command.name} ${optionSyntax(name, option)}（${option.description}）`
}
