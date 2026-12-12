/** 参数在用法里的写法，报错和 `--help` 共用 */

import type { OptionSpec, PositionalSpec } from '../api/arguments.ts'

/** 位置参数：`<rule>`、`<files...>` */
export function placeholder(positional: PositionalSpec): string {
  return `<${positional.name}${positional.variadic === true ? '...' : ''}>`
}

/** 参数：开关是 `--name`，带值的是 `--name <值>` */
export function optionSyntax(name: string, option: OptionSpec): string {
  return `--${name}${option.type === 'boolean' ? '' : ' <值>'}`
}
