/**
 * 插件和配置的形状，以及 `definePlugin` 用来检查声明的类型：
 * 每条命令的 `run` 要按它声明的 `args` 写，各个 `run` 要求的选项合起来就是插件工厂的参数。
 */

import type { LoadRun } from './command.ts'
import type { ContextOf } from './context.ts'
import type { NoArguments, ArgumentsSpec, InferArguments } from './arguments.ts'

/**
 * 插件新增的命令，两种写法选一种：
 * - 普通命令：写 `run`
 * - 带子命令的命令（`subcommands`）：自己不带 `run`，执行的是子命令，命令行上写 `pnpm ruleo 命令 子命令`。
 *   默认每次只执行一条；写了 `multiple: true` 时一次可以执行几条
 */
interface CommandDeclaration {
  description: string
  /**
   * 别名：命令行上写它和写命令名一样，如 `aliases: ['g']` 让 `ruleo g` 等于 `ruleo generate`。
   * 规则和命令名一样，和所有命令名、别名一起查重；输出（状态行、`--json`、报错）里一律用命令名
   */
  aliases?: readonly string[]
  /** 普通命令的参数；`multiple` 时由几条子命令共用，不能有位置参数（位置参数是子命令的名字） */
  args?: ArgumentsSpec
  run?: () => Promise<unknown>
  /** 键是子命令名。`multiple` 的命令可以写成 `{}`：子命令都由别的插件加 */
  subcommands?: Record<string, SubcommandDeclaration>
  /**
   * 一次可以执行几条子命令：不写子命令名时全部执行，写几个名字就执行那几条（同时跑，互不影响，不能设 exitCode）；
   * 别的插件能用 `subcommands` 往里加。参数由几条共用，写在命令的 `args` 里，不写在子命令上
   */
  multiple?: true
  /** 每次只执行一条时，只写命令名执行哪一条；不写时要求写子命令 */
  default?: string
  /**
   * 不依赖项目配置：ruleo.config.ts 加载失败、或里面的插件注册不上时，这条命令不跟着失败，
   * 警告一句、只用内置插件和空的设置照常执行。给在项目外也要能用的命令（create、self-update）。
   * 只有内置插件能写：外部插件本身就来自 ruleo.config.ts，配置读不了时它们根本不在
   */
  standalone?: true
  /**
   * 命令名后面写的词原样交给 `run`，内核不解析：给把参数转给别的命令行工具的命令（`i18n` 转给 x18n）。
   * `args` 只能声明一个 variadic 的位置参数，它收下命令名后面的全部词，`--help`、`--json`、`--` 也在里面；
   * ruleo 自己的全局参数只能写在命令名前面（`pnpm ruleo --help i18n` 看这条命令的说明）。不能和 `subcommands` 一起用
   */
  passthrough?: true
}

/**
 * 一条子命令。参数写在这里；所在的命令是 `multiple` 的时，参数写在命令上，`run` 按那一份写。
 * `run` 在这里是可选的、由 `Checked` 要求：写成必填的话，漏写 run 会让整份声明推不出来，别处的错跟着报不出来
 */
export interface SubcommandDeclaration {
  description: string
  /** 别名：写在命令名后面和写子命令名一样，和同一条命令的子命令名、别名一起查重 */
  aliases?: readonly string[]
  args?: ArgumentsSpec
  run?: () => Promise<unknown>
}

export interface PluginDeclaration {
  name: string
  /** 插件按哪个版本的插件 API 写，不兼容时 CLI 报错 */
  apiVersion: number
  commands?: Record<string, CommandDeclaration>
  /**
   * 往别的命令里加子命令：第一层是命令名，第二层是子命令名，如 `{ check: { 'i18n-keys': { … } } }`。
   * 那个命令要声明了 `multiple: true`；只能新增，和已有的子命令重名时报错
   */
  subcommands?: Record<string, Record<string, SubcommandDeclaration>>
}

/** `ruleo.config.ts` 的 plugins 里放的东西：声明加上使用方传的选项 */
export interface Plugin extends PluginDeclaration {
  options?: unknown
}

/** 脚本说明：`ruleo run` 的列表里显示在脚本名后面，也能搜到 */
export interface ScriptInfo {
  /**
   * 通用的：脚本名 → 说明，每个包里叫这个名字的脚本都用它，如 `dev: '启动开发服务器'`。
   * 常见的脚本名内置了说明，这里写的优先；写成 `''` 去掉内置的
   */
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

/**
 * 项目来自哪个模板，`ruleo create` 创建项目时写上。`ruleo generate` 从这里拉生成器；
 * `ruleo upgrade-template` 从 `commit` 合并到新的模板，合并后更新它
 */
export interface TemplateConfig {
  /** 模板名，模板仓库的 `templates/<name>/` */
  name: string
  /** 模板仓库：git 地址，或本机的目录（只在这台机器上有效） */
  source?: string
  /** 创建时用的分支、tag 或 commit */
  ref?: string
  /** 项目现在对应模板仓库的哪个提交 */
  commit?: string
}

/** `ruleo generate` 从哪个模板仓库拉生成器、项目自己的名字规则；命令行的 `--source` / `--ref` 临时覆盖来源 */
export interface GenerateConfig {
  /** 模板仓库：git 地址，或本地目录（相对仓库根目录）。没写时用 `template.source`，再其次是 `@ruleo/templates` 默认的模板仓库 */
  source?: string
  /** 分支、tag 或 commit。没写时 git 地址拉 `@ruleo/templates` 默认的分支，本地目录读工作区 */
  ref?: string
  /** 生成器名 → 名字规则；写了模板仓库里没有的生成器时 `ruleo generate` 报错 */
  names?: Record<string, NameRule>
}

/** `ruleo.config.ts` 的默认导出 */
export interface Config {
  plugins?: Plugin[]
  /** 项目来自哪个模板，由 `ruleo create` 写上 */
  template?: TemplateConfig
  scriptInfo?: ScriptInfo
  generate?: GenerateConfig
}

/** 插件经上下文读到的配置：`Config` 里 `plugins` 以外的部分 */
export type ProjectConfig = Omit<Config, 'plugins'>

type ArgumentsOf<Command> = Command extends { args: infer Arguments extends ArgumentsSpec }
  ? Arguments
  : NoArguments

/** 一组子命令的 `run` */
type SubcommandLoads<Subcommands> = {
  [Name in keyof Subcommands]: Subcommands[Name] extends { run: infer Load } ? Load : never
}[keyof Subcommands]

/** 插件里所有的 `run` */
type Loads<Declaration extends PluginDeclaration> =
  | {
      [Name in keyof Declaration['subcommands']]: SubcommandLoads<Declaration['subcommands'][Name]>
    }[keyof Declaration['subcommands']]
  | {
      [Name in keyof Declaration['commands']]: Declaration['commands'][Name] extends {
        run: infer Load
      }
        ? Load
        : Declaration['commands'][Name] extends { subcommands: infer Subcommands }
          ? SubcommandLoads<Subcommands>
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

interface CheckedRun<Command, Options> {
  run: LoadRun<InferArguments<ArgumentsOf<Command>>, Options>
}

/**
 * 不该写的字段。不写成 never：和声明取交集时，写了的值（如 `'x'`）和 never 对不上，
 * TypeScript 会把整条命令的类型化成 never，报错落到每个字段上；换成带说明的对象，报错只落在这个字段上、带着说明
 */
type Forbidden<Reason extends string> = { [Key in Reason]: never }

/** `multiple` 的命令里的子命令：`args` 在命令上，`Load` 按它写 */
interface CheckedSharing<Load> {
  args?: Forbidden<'multiple 的命令，参数由几条子命令共用：写在命令的 args 里'>
  run: Load
}

type CheckedCommand<Command, Options> = Command extends {
  subcommands: infer Subcommands extends Record<string, unknown>
}
  ? {
      run?: Forbidden<'带子命令的命令不能有自己的 run'>
      passthrough?: Forbidden<'passthrough 的命令不分子命令：去掉 subcommands 或 passthrough'>
    } & (Command extends { multiple: true }
      ? {
          default?: Forbidden<'multiple 的命令不写子命令时全部执行，没有 default'>
          subcommands: {
            [Name in keyof Subcommands]: CheckedSharing<
              LoadRun<InferArguments<ArgumentsOf<Command>>, Options>
            >
          }
        }
      : {
          args?: Forbidden<'每次只执行一条子命令的命令不能有自己的 args：写进用到它的子命令里'>
          default?: Forbidden<'default 要写成一条子命令的名字'> | keyof Subcommands
          subcommands: { [Name in keyof Subcommands]: CheckedRun<Subcommands[Name], Options> }
        })
  : CheckedRun<Command, Options> & {
      multiple?: Forbidden<'只有带子命令的命令能写 multiple'>
      default?: Forbidden<'只有带子命令的命令能写 default'>
    }

/** 和声明取交集：`run` 指向的模块不是按这条命令的 `args` 写的，报错落在 `run` 那一行 */
export interface Checked<Declaration extends PluginDeclaration> {
  commands?: {
    [Name in keyof Declaration['commands']]: CheckedCommand<
      Declaration['commands'][Name],
      OptionsOf<Declaration>
    >
  }
  subcommands?: {
    [Command in keyof Declaration['subcommands']]: {
      // 按那个命令的 args 写，命令可能在别的插件里：这里不检查 args，只检查选项
      [Name in keyof Declaration['subcommands'][Command]]: CheckedSharing<
        LoadRun<never, OptionsOf<Declaration>>
      >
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
