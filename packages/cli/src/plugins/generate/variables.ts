/**
 * 命令行上的名字和 `--set 选项=值` → 模板里的变量。都是调用方的问题，报错第一句告诉调用方怎么改。
 *
 * 生成器的选项是运行时从模板仓库读到的，内核不认识它们，所以统一写成 `--set 选项=值`，在这里按声明校验。
 */

import type { Generator } from './types.ts'
import type { Variables } from './template.ts'

import { nameProblem } from './names.ts'
import { generateError } from './errors.ts'

/**
 * `path` 是名字原样，`name` 是名字的最后一段，`directory` 是去掉最后一段的部分（`users/UserCard` 的 `users`，
 * 只有一段时是空字符串），其余是生成器的选项
 */
export function resolveVariables(
  generator: Generator,
  name: string,
  settings: readonly string[],
): Variables {
  const problem = nameProblem(generator, name)
  if (problem !== undefined) {
    throw generateError(
      'INVALID_NAME',
      `换一个名字：${name} ${problem}。生成器 ${generator.generator} 的名字是${generator.name.description}，如 ${generator.name.example}。`,
    )
  }
  const given = parseSettings(generator, settings)
  const separator = name.lastIndexOf('/')
  const variables = new Map([
    ['path', name],
    ['name', name.slice(separator + 1)],
    ['directory', separator === -1 ? '' : name.slice(0, separator)],
  ])
  for (const [key, option] of Object.entries(generator.options)) {
    const value = given.get(key) ?? option.default
    // 空值也算没写：多半是脚本里的变量没有值，照着生成会得到缺内容的代码
    if (option.required === true && (value === undefined || value.trim() === '')) {
      throw generateError(
        'MISSING_OPTION',
        `加上 --set ${key}=<值>（${option.description}）：生成器 ${generator.generator} 的 ${key} 是必填的${value === undefined ? '' : '，不能是空的'}。`,
      )
    }
    variables.set(key, value ?? '')
  }
  return variables
}

/** `--set` 的每一项拆成选项和值，按声明校验 */
function parseSettings(generator: Generator, settings: readonly string[]): Map<string, string> {
  const given = new Map<string, string>()
  const declared = Object.keys(generator.options)
  for (const setting of settings) {
    const separator = setting.indexOf('=')
    if (separator <= 0) {
      throw generateError(
        'MALFORMED_SET',
        `把 --set ${setting} 写成 --set 选项=值：--set 的值要带 =，左边是选项名。`,
      )
    }
    const key = setting.slice(0, separator)
    const value = setting.slice(separator + 1)
    const option = generator.options[key]
    if (option === undefined || !Object.hasOwn(generator.options, key)) {
      throw generateError(
        'UNKNOWN_OPTION',
        declared.length === 0
          ? `去掉 --set ${setting}：生成器 ${generator.generator} 没有选项。`
          : `把 --set ${setting} 的 ${key} 换成生成器 ${generator.generator} 的选项：${declared.join('、')}。`,
      )
    }
    if (given.has(key)) {
      throw generateError('DUPLICATE_OPTION', `去掉多写的 --set ${key}=…：同一个选项只能写一次。`)
    }
    if (option.choices !== undefined && !option.choices.includes(value)) {
      throw generateError(
        'INVALID_CHOICE',
        `把 --set ${setting} 的值改成 ${option.choices.join('、')} 中的一个：生成器 ${generator.generator} 的 ${key} 只接受这几个值。`,
      )
    }
    given.set(key, value)
  }
  return given
}
