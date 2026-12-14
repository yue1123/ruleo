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

/** 一个脚本的设置 */
export interface ScriptSettings {
  /** 这个脚本做什么，`ruleo run` 的列表里显示在脚本名后面，也能搜到 */
  description?: string
}

/** 某一个包的设置 */
export interface PackageSettings {
  /** 按脚本名，覆盖 `Config.scripts` 里同名的设置 */
  scripts?: Record<string, ScriptSettings>
}

/** `ruleo.config.ts` 的默认导出 */
export interface Config {
  plugins?: Plugin[]
  /** 通用的脚本设置：按脚本名，对每个包里的同名脚本都生效，如 `dev: { description: '启动开发服务器' }` */
  scripts?: Record<string, ScriptSettings>
  /**
   * 针对某一个包的设置：键是包名、相对仓库根目录的目录或 `.`（根目录）。
   * 写了仓库里没有的包、包里没有的脚本时报错
   */
  packages?: Record<string, PackageSettings>
}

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
