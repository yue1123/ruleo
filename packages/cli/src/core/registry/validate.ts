/**
 * 检查一个插件的声明。插件可能是手写的对象、没经过类型检查，声明写错要在注册时就报出来，
 * 并且算到插件头上：等到解析参数时才发现，报错会变成「使用者把参数写错了」。
 */

import type { CliError } from '../errors.ts'
import type { Plugin } from '../../api/plugin.ts'

import { cliError } from '../errors.ts'
import { isGlobalFlag, isGlobalShort } from '../reserved.ts'

/** 命令名：小写字母、数字和 `-`，可以用 `:` 分段 */
const COMMAND_NAME = /^[a-z][\da-z-]*(?::[a-z][\da-z-]*)*$/u
/** 参数名、位置参数名、单项名 */
const WORD = /^[a-z][\da-z]*(?:-[\da-z]+)*$/u
const TYPES = new Set(['boolean', 'number', 'string'])

type Fields = Record<string, unknown>
/** 第一个参数说哪里错了（接在「插件「x」」后面），第二个是改法 */
type Fail = (where: string, fix: string) => CliError

export function validatePlugin(plugin: Plugin): void {
  const fail: Fail = (where, fix) =>
    cliError('PLUGIN_INVALID', `插件「${plugin.name}」${where}：${fix}`)

  const commands: unknown = plugin.commands ?? {}
  if (!isRecord(commands)) {
    throw fail('的 commands 写错了', "写成对象 commands: { '命令名': { description, run } }。")
  }
  for (const [name, command] of Object.entries(commands)) validateCommand(name, command, fail)

  const groups: unknown = plugin.items ?? {}
  if (!isRecord(groups)) {
    throw fail(
      '的 items 写错了',
      "写成对象 items: { '组命令': { '单项名': { description, run } } }。",
    )
  }
  for (const [group, items] of Object.entries(groups)) {
    if (!isRecord(items)) {
      throw fail(`的 items.${group} 写错了`, "写成对象 { '单项名': { description, run } }。")
    }
    for (const [name, item] of Object.entries(items)) {
      const where = `的单项 ${group}.${name}`
      if (!WORD.test(name)) throw fail(where, '单项名只能用小写字母、数字和 -，以字母开头。')
      if (!isRecord(item)) throw fail(where, '写成对象 { description, run }。')
      requireDescription(item, where, fail)
      requireRun(item, where, fail)
    }
  }
}

function validateCommand(name: string, command: unknown, fail: Fail): void {
  const where = `的命令 ${name}`
  if (!COMMAND_NAME.test(name)) {
    throw fail(
      where,
      '命令名只能用小写字母、数字和 -，以字母开头，用 : 分段（如 deploy:preview）。',
    )
  }
  if (!isRecord(command)) throw fail(where, '写成对象 { description, run }。')
  requireDescription(command, where, fail)
  if (command.group !== undefined && command.group !== true) {
    throw fail(where, 'group 只能写 true；不是组命令就去掉它。')
  }
  if (command.subcommands !== undefined) {
    validateSubcommands(name, command, fail)
    return
  }
  if (command.default !== undefined) {
    throw fail(
      where,
      'default 说的是不写子命令时执行哪一条，只有写了 subcommands 的命令能用：去掉 default。',
    )
  }
  const isGroup = command.group === true
  if (isGroup && command.run !== undefined) {
    throw fail(
      where,
      '组命令执行的是各插件加进来的单项，不能有 run：去掉 run，或去掉 group: true。',
    )
  }
  if (!isGroup) requireRun(command, where, fail)
  validateArguments(command.args, { isGroup }, where, fail)
}

/** 带子命令的命令：自己只是个名字和说明，参数和 run 都在子命令里 */
function validateSubcommands(name: string, command: Fields, fail: Fail): void {
  const where = `的命令 ${name}`
  if (command.group === true) {
    throw fail(
      where,
      '组命令和子命令只能选一种：执行各插件加进来的单项就去掉 subcommands，否则去掉 group: true。',
    )
  }
  if (command.run !== undefined) {
    throw fail(
      where,
      '带子命令的命令执行的是子命令，不能有自己的 run：把它挪进一条子命令，再用 default 指定只写命令名时执行这一条。',
    )
  }
  if (command.args !== undefined) {
    throw fail(where, '带子命令的命令不能有自己的 args：参数写进用到它的子命令里。')
  }
  const { subcommands } = command
  if (!isRecord(subcommands) || Object.keys(subcommands).length === 0) {
    throw fail(where, "subcommands 写成非空的对象 { '子命令名': { description, run } }。")
  }
  for (const [shortName, subcommand] of Object.entries(subcommands)) {
    const subcommandWhere = `的子命令 ${name} ${shortName}`
    if (!COMMAND_NAME.test(shortName)) {
      throw fail(
        subcommandWhere,
        '子命令名和命令名的规则一样：小写字母、数字和 -，以字母开头，可以用 : 分段。',
      )
    }
    if (!isRecord(subcommand)) throw fail(subcommandWhere, '写成对象 { description, run }。')
    for (const field of ['group', 'subcommands', 'default']) {
      if (subcommand[field] !== undefined) {
        throw fail(subcommandWhere, `子命令下面不再分组、也不再分子命令：去掉 ${field}。`)
      }
    }
    requireDescription(subcommand, subcommandWhere, fail)
    requireRun(subcommand, subcommandWhere, fail)
    validateArguments(subcommand.args, { isGroup: false }, subcommandWhere, fail)
  }
  const fallback = command.default
  if (
    fallback !== undefined &&
    (typeof fallback !== 'string' || !Object.hasOwn(subcommands, fallback))
  ) {
    throw fail(
      where,
      `default 要写成一条子命令的名字（${Object.keys(subcommands).join('、')}），或者去掉它、要求使用者写子命令。`,
    )
  }
}

/** 命令或子命令的 args */
function validateArguments(
  declared: unknown,
  { isGroup }: { isGroup: boolean },
  where: string,
  fail: Fail,
): void {
  const spec = declared ?? {}
  if (!isRecord(spec)) {
    throw fail(where, 'args 写成 defineArguments({ options, positionals })。')
  }
  const options = spec.options ?? {}
  if (!isRecord(options)) {
    throw fail(where, "args.options 写成对象 { '参数名': { type, description } }。")
  }
  validateOptions(options, where, fail)

  const positionals = spec.positionals ?? []
  if (!Array.isArray(positionals)) {
    throw fail(where, 'args.positionals 写成数组 [{ name, description }]。')
  }
  if (isGroup && positionals.length > 0) {
    throw fail(where, '组命令的位置参数用来选要跑的单项，不能自己声明：去掉 args.positionals。')
  }
  validatePositionals(positionals, new Set(Object.keys(options)), where, fail)
}

function validateOptions(options: Fields, command: string, fail: Fail): void {
  const shorts = new Set<string>()
  for (const [name, option] of Object.entries(options)) {
    const where = `${command}声明的参数 --${name}`
    if (isGlobalFlag(name)) throw fail(where, '它是内核的参数，给它换个名字。')
    if (!WORD.test(name)) throw fail(where, '参数名只能用小写字母、数字和 -，以字母开头。')
    if (name.startsWith('no-')) {
      throw fail(
        where,
        `名字不能以 no- 开头：声明成 ${name.slice(3)}，命令行上写 --${name} 就是关掉它。`,
      )
    }
    if (!isRecord(option) || typeof option.type !== 'string' || !TYPES.has(option.type)) {
      throw fail(where, 'type 只能是 boolean、string 或 number。')
    }
    requireDescription(option, where, fail)
    validateShort(option.short, shorts, where, fail)
    validateValues(option, where, fail)
  }
}

/** 简写：一个字母，不和全局参数、同一条命令的其他参数重复 */
function validateShort(short: unknown, used: Set<string>, where: string, fail: Fail): void {
  if (short === undefined) return
  if (typeof short !== 'string' || !/^[A-Za-z]$/u.test(short)) {
    throw fail(where, 'short 只能是一个字母。')
  }
  if (isGlobalShort(short) || used.has(short)) {
    throw fail(where, `简写 -${short} 已经被别的参数用了，换一个字母或去掉 short。`)
  }
  used.add(short)
}

/** multiple、choices、default 之间以及它们和 type 是否对得上 */
function validateValues(option: Fields, where: string, fail: Fail): void {
  const { type, choices, multiple } = option
  if (multiple === true && type === 'boolean') {
    throw fail(where, '开关不能写多次：去掉 multiple，或把 type 改成 string。')
  }
  const hasChoices = Array.isArray(choices)
  if (choices !== undefined) {
    const isValid =
      type === 'string' &&
      hasChoices &&
      choices.length > 0 &&
      choices.every((choice) => typeof choice === 'string')
    if (!isValid) {
      throw fail(where, 'choices 只能给 string 类型的参数用，写成非空的字符串数组。')
    }
  }
  if (option.default === undefined) return
  if (option.required === true) throw fail(where, 'required 和 default 只写一个。')
  if (multiple === true) throw fail(where, '可以写多次的参数没写时是空数组，不支持 default。')
  const actual: string = typeof option.default
  if (actual !== type) throw fail(where, `default 要和 type 一致，写成 ${String(type)}。`)
  if (hasChoices && !(choices as unknown[]).includes(option.default)) {
    throw fail(where, 'default 要是 choices 里的一个值。')
  }
}

function validatePositionals(
  positionals: unknown[],
  optionNames: Set<string>,
  command: string,
  fail: Fail,
): void {
  const names = new Set<string>()
  let previous: Fields | undefined
  for (const [index, positional] of positionals.entries()) {
    const where = `${command}的第 ${String(index + 1)} 个位置参数`
    if (!isRecord(positional)) throw fail(where, '写成对象 { name, description }。')
    const { name } = positional
    if (typeof name !== 'string' || !WORD.test(name)) {
      throw fail(where, 'name 只能用小写字母、数字和 -，以字母开头。')
    }
    requireDescription(positional, where, fail)
    if (names.has(name) || optionNames.has(name)) {
      throw fail(where, `${name} 这个名字已经用过了（参数和位置参数都按名字放进 args）：换个名字。`)
    }
    names.add(name)
    if (previous?.variadic === true) {
      throw fail(where, 'variadic 的位置参数会收下后面所有的词，只能放在最后。')
    }
    if (previous !== undefined && positional.required === true && previous.required !== true) {
      throw fail(where, '必填的位置参数要写在可选的前面。')
    }
    previous = positional
  }
}

function requireDescription(target: Fields, where: string, fail: Fail): void {
  if (typeof target.description === 'string' && target.description.trim() !== '') return
  throw fail(where, '加上 description，用一句话说明它做什么，--help 里要显示。')
}

function requireRun(target: Fields, where: string, fail: Fail): void {
  if (typeof target.run === 'function') return
  throw fail(where, "run 写成 () => import('./模块.ts')，模块导出 run(context)。")
}

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
