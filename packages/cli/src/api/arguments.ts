/** 参数声明，以及从声明推出的 `context.args` 的类型。声明是纯数据：`--help`、校验和类型都从它来 */

/** 一个 `--名字` 参数 */
export interface OptionSpec {
  /** boolean 是开关，可以写成 `--no-名字`；number 由内核转换，写的不是数字时报错 */
  type: 'boolean' | 'number' | 'string'
  description: string
  /** 单个字母的简写：`v` 对应 `-v` */
  short?: string
  required?: boolean
  /** 没写这个参数时的值，类型和 type 一致 */
  default?: boolean | number | string
  /** 只接受这几个值（只对 string） */
  choices?: readonly string[]
  /** 可以写多次，值是数组（boolean 不支持） */
  multiple?: boolean
}

/** 一个位置参数：按声明的顺序，对应命令行里不带 `--` 的词 */
export interface PositionalSpec {
  name: string
  description: string
  required?: boolean
  /** 收下剩下所有的词，值是数组；只能是最后一个 */
  variadic?: boolean
}

/** 一条命令的参数。写成 `defineArguments({ … })` 单独一个常量，声明和 `run` 模块都引用它 */
export interface ArgumentsSpec {
  options?: Record<string, OptionSpec>
  positionals?: readonly PositionalSpec[]
}

/** 没有参数的命令 */
export type NoArguments = Record<never, never>

/** 命令行上的一个值 */
export type ArgumentValue = boolean | number | string | number[] | string[] | undefined

/** 解析出来的全部参数：键是声明里的名字 */
export type ArgumentValues = Record<string, ArgumentValue>

type Scalar<Spec extends OptionSpec> = Spec extends { choices: readonly (infer Choice)[] }
  ? Choice
  : Spec['type'] extends 'boolean'
    ? boolean
    : Spec['type'] extends 'number'
      ? number
      : string

type OptionValue<Spec extends OptionSpec> = Spec extends { multiple: true }
  ? Scalar<Spec>[]
  : Scalar<Spec>

/** 一定有值的参数：必填、有默认值，或可以写多次（没写时是空数组） */
type AlwaysPresent<Spec extends OptionSpec> = Spec extends
  { default: boolean | number | string } | { multiple: true } | { required: true }
  ? true
  : false

type Simplify<Type> = { [Key in keyof Type]: Type[Key] }

type InferOptions<Options> =
  Options extends Record<string, OptionSpec>
    ? {
        -readonly [
          Name in keyof Options as AlwaysPresent<Options[Name]> extends true ? Name : never
        ]: OptionValue<Options[Name]>
      } & {
        -readonly [
          Name in keyof Options as AlwaysPresent<Options[Name]> extends true ? never : Name
        ]?: OptionValue<Options[Name]>
      }
    : NoArguments

type PositionalValue<Spec extends PositionalSpec> = Spec extends { variadic: true }
  ? string[]
  : Spec extends { required: true }
    ? string
    : string | undefined

type InferPositionals<Positionals> = Positionals extends readonly PositionalSpec[]
  ? { [Spec in Positionals[number] as Spec['name']]: PositionalValue<Spec> }
  : NoArguments

/** `context.args` 的类型：参数和位置参数都按名字取 */
export type InferArguments<Arguments extends ArgumentsSpec> = Simplify<
  InferOptions<Arguments extends { options: infer Options } ? Options : undefined> &
    InferPositionals<Arguments extends { positionals: infer Positionals } ? Positionals : undefined>
>
