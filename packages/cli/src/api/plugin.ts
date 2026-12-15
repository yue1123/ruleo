/**
 * 插件和配置的形状，以及 `definePlugin` 用来检查声明的类型：
 * 每条命令的 `run` 要按它声明的 `args` 写，各个 `run` 要求的选项合起来就是插件工厂的参数。
 */

import type { LoadRun } from './command.ts'
import type { ContextOf } from './context.ts'
import type { NoArguments, ArgumentsSpec, InferArguments } from './arguments.ts'

/** 插件新增的命令。组命令（`group: true`）自己不带 `run`，执行的是各插件加进来的单项 */
interface CommandDeclaration {
  description: string
  /** 组命令的参数由所有单项共用，不能有位置参数（位置参数用来选单项） */
  args?: ArgumentsSpec
  run?: () => Promise<unknown>
  group?: true
}

/** 往组命令里加的单项，全名是 `组命令.单项` */
interface ItemDeclaration {
  description: string
  run: () => Promise<unknown>
}

export interface PluginDeclaration {
  name: string
  /** 插件按哪个版本的插件 API 写，不兼容时 CLI 报错 */
  apiVersion: number
  commands?: Record<string, CommandDeclaration>
  /** 第一层是组命令的名字，第二层是单项的名字；只能新增，和已有单项重名时报错 */
  items?: Record<string, Record<string, ItemDeclaration>>
}

/** `ruleo.config.ts` 的 plugins 里放的东西：声明加上使用方传的选项 */
export interface Plugin extends PluginDeclaration {
  options?: unknown
}

/** 脚本说明：`ruleo run` 的列表里显示在脚本名后面，也能搜到 */
export interface ScriptInfo {
  /** 通用的：脚本名 → 说明，每个包里叫这个名字的脚本都用它，如 `dev: '启动开发服务器'` */
  common?: Record<string, string>
  /**
   * 针对某一个包：包 → (脚本名 → 说明)，覆盖 `common` 里同名的；写成 `''` 去掉通用的。
   * 包写包名、相对仓库根目录的目录或 `.`（根目录）；写了仓库里没有的包、包里没有的脚本时那条不生效，`ruleo run` 打警告
   */
  packages?: Record<string, Record<string, string>>
}

/**
 * 项目给 `ruleo generate` 的一个生成器的名字加的规则：叠加在模板仓库的规则上，名字两边都要符合，
 * 所以项目只能收紧，不能放宽
 */
export interface NameRule {
  /** 正则，对整个名字匹配（不用写 ^ 和 $，按 u 模式解析），和模板仓库 generators.json 的 `name.pattern` 一样 */
  pattern: string
  /** 名字怎么写：报错和生成器列表里给人和 agent 看 */
  description: string
  /** 一个符合全部规则的名字，代替模板仓库的例子；模板的例子不符合这条规则时必须写 */
  example?: string
}

/** `ruleo generate` 从哪个模板仓库拉生成器、项目自己的名字规则；命令行的 `--source` / `--ref` 临时覆盖来源 */
export interface GenerateConfig {
  /** 模板仓库：git 地址，或本地目录（相对仓库根目录）。没写时用 `@ruleo/create` 默认的模板仓库 */
  source?: string
  /** 分支、tag 或 commit。没写时 git 地址拉 `@ruleo/create` 默认的分支，本地目录读工作区 */
  ref?: string
  /** 生成器名 → 名字规则；写了模板仓库里没有的生成器时 `ruleo generate` 报错 */
  names?: Record<string, NameRule>
}

/** `ruleo.config.ts` 的默认导出 */
export interface Config {
  plugins?: Plugin[]
  scriptInfo?: ScriptInfo
  generate?: GenerateConfig
}

/** 插件经上下文读到的配置：`Config` 里 `plugins` 以外的部分 */
export type ProjectConfig = Omit<Config, 'plugins'>

type ArgumentsOf<Command> = Command extends { args: infer Arguments extends ArgumentsSpec }
  ? Arguments
  : NoArguments

/** 插件里所有的 `run` */
type Loads<Declaration extends PluginDeclaration> =
  | {
      [Group in keyof Declaration['items']]: {
        [Name in keyof Declaration['items'][Group]]: Declaration['items'][Group][Name] extends {
          run: infer Load
        }
          ? Load
          : never
      }[keyof Declaration['items'][Group]]
    }[keyof Declaration['items']]
  | {
      [Name in keyof Declaration['commands']]: Declaration['commands'][Name] extends {
        run: infer Load
      }
        ? Load
        : never
    }[keyof Declaration['commands']]

/** 一个 `run` 要求的选项；没用到选项的是 unknown */
type OptionsOfLoad<Load> = Load extends () => Promise<{
  run: (context: ContextOf<infer _Values, infer Options>) => unknown
}>
  ? Options
  : unknown

/**
 * 插件的选项：各个 `run` 要求的选项的交集，工厂的参数要同时满足它们。
 * 把每个要求放到函数参数的位置上再推一次，多个候选会合成交集；都没要求时是 unknown。
 */
type OptionsOf<Declaration extends PluginDeclaration> = (
  Loads<Declaration> extends infer Load
    ? Load extends unknown
      ? (options: OptionsOfLoad<Load>) => void
      : never
    : never
) extends (options: infer Options) => void
  ? Options
  : unknown

type CheckedCommand<Command, Options> = Command extends { group: true }
  ? { run?: never }
  : { run: LoadRun<InferArguments<ArgumentsOf<Command>>, Options> }

/** 和声明取交集：`run` 指向的模块不是按这条命令的 `args` 写的，报错落在 `run` 那一行 */
export interface Checked<Declaration extends PluginDeclaration> {
  commands?: {
    [Name in keyof Declaration['commands']]: CheckedCommand<
      Declaration['commands'][Name],
      OptionsOf<Declaration>
    >
  }
  items?: {
    [Group in keyof Declaration['items']]: {
      // 单项按组命令的 args 写，组命令可能在别的插件里：这里不检查 args，只检查选项
      [Name in keyof Declaration['items'][Group]]: { run: LoadRun<never, OptionsOf<Declaration>> }
    }
  }
}

/** 没有 `run` 用到选项时工厂不带参数；选项里都是可选字段时参数可以不写 */
type OptionsParameter<Options> = unknown extends Options
  ? []
  : undefined extends Options
    ? [options?: Options]
    : [options: Options]

/** 在 `ruleo.config.ts` 里调用：`plugins: [deploy({ target: 'staging' })]` */
export type PluginFactory<Declaration extends PluginDeclaration> = (
  ...options: OptionsParameter<OptionsOf<Declaration>>
) => Plugin
