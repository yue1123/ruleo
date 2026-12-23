/**
 * 第一步：把命令行分成「全局参数、命令名、其余」。语法固定为
 *
 *   ruleo [全局参数] <命令> [子命令] [参数和全局参数]
 *
 * 命令名是全局参数之后的第一个词。命令的参数要等查到命令、拿到它的声明才能解析，
 * 所以命令名前面只认全局参数，其他以 - 开头的词直接报错：不去猜它带不带值。
 * 每次只执行一条的子命令，名字也要紧跟在命令名后面（中间只能有全局参数），见 splitSubcommand；
 * 一次可以执行几条的（`multiple`）共用一份参数，不用分，见 parse.ts。
 */

import type { GlobalFlag, GlobalFlags } from '../reserved.ts'

import { cliError } from '../errors.ts'
import { GLOBAL_FLAGS } from '../reserved.ts'
import { closest } from '../../api/suggest.ts'
import { ruleoCommand } from '../../api/ruleo-command.ts'

/** 全局参数在命令行上的写法 → 名字 */
const SPELLINGS = new Map<string, GlobalFlag>()
for (const [name, { short }] of Object.entries(GLOBAL_FLAGS)) {
  SPELLINGS.set(`--${name}`, name as GlobalFlag)
  if (short !== undefined) SPELLINGS.set(`-${short}`, name as GlobalFlag)
}

const LONG_SPELLINGS = Object.keys(GLOBAL_FLAGS).map((name) => `--${name}`)

export function noFlags(): GlobalFlags {
  return { help: false, json: false, patch: false, debug: false }
}

export interface Split {
  /** 写在命令名前面的全局参数 */
  flags: GlobalFlags
  command: string | undefined
  /** 命令名后面的部分，原样留给下一步 */
  rest: string[]
}

export function split(argv: string[]): Split {
  const { flags, rest } = takeGlobalFlags(argv)
  const [command, ...following] = rest
  if (command?.startsWith('-') === true) throw beforeCommand(command, following)
  return { flags, command, rest: following }
}

export interface SubcommandSplit {
  /** 写在命令名和子命令名之间的全局参数 */
  flags: GlobalFlags
  /** 没写子命令时是 undefined */
  subcommand: string | undefined
  /** 子命令名后面的部分；没写子命令时是全局参数之后的全部 */
  rest: string[]
}

/**
 * 每次只执行一条子命令时再分一次：跳过全局参数，下一个词不以 - 开头就是子命令名。
 * 以 - 开头（参数或 `--`）说明没写子命令，剩下的原样留给默认的子命令：
 * 子命令的参数要等知道是哪条子命令才能解析，同样不去猜 `--x y` 里的 y 是不是子命令名。
 */
export function splitSubcommand(words: string[]): SubcommandSplit {
  const { flags, rest } = takeGlobalFlags(words)
  const [subcommand, ...following] = rest
  if (subcommand === undefined || subcommand.startsWith('-')) {
    return { flags, subcommand: undefined, rest }
  }
  return { flags, subcommand, rest: following }
}

/** 取下开头连着的全局参数 */
export function takeGlobalFlags(words: string[]): { flags: GlobalFlags; rest: string[] } {
  const flags = noFlags()
  for (const [index, word] of words.entries()) {
    const flag = SPELLINGS.get(word)
    if (flag === undefined) return { flags, rest: words.slice(index) }
    flags[flag] = true
  }
  return { flags, rest: [] }
}

/** `following` 是它后面的词 */
function beforeCommand(word: string, following: string[]): Error {
  const [name = word] = word.split('=', 1)
  const similar = closest(name, LONG_SPELLINGS)
  const allowed = `命令名前面只能写全局参数（${LONG_SPELLINGS.join('、')}）`
  if (SPELLINGS.has(name)) {
    return cliError('OPTION_BEFORE_COMMAND', `${name} 是开关，不带值：直接写 ${name}，${allowed}。`)
  }
  // 后面没有命令名（ruleo --version）：不是写错了位置，叫人挪到命令名后面也一样报错
  if (similar === undefined && following.every((each) => each.startsWith('-'))) {
    return cliError(
      'OPTION_BEFORE_COMMAND',
      `没有 ${name} 这个全局参数：运行 ${ruleoCommand()} --help 查看所有命令和参数，${allowed}。`,
    )
  }
  return cliError(
    'OPTION_BEFORE_COMMAND',
    similar === undefined
      ? `把 ${name} 写到命令名后面：${ruleoCommand()} <命令> ${name}，${allowed}。`
      : `没有 ${name} 这个全局参数，你是不是想写 ${similar}：${allowed}。`,
  )
}

/**
 * 不解析，直接看命令行里有没有写全局参数：报错和调试输出要用，而出错时可能还没解析到那里
 * （配置文件写错、命令不存在）。`--` 之后的不算。
 */
export function peekGlobalFlags(argv: string[]): GlobalFlags {
  const flags = noFlags()
  const end = argv.indexOf('--')
  const words = end === -1 ? argv : argv.slice(0, end)
  for (const word of words) {
    const flag = SPELLINGS.get(word)
    if (flag !== undefined) flags[flag] = true
  }
  return flags
}
