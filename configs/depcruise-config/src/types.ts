import type { ICruiseOptions, IForbiddenRuleType } from 'dependency-cruiser'

import type { RuleName } from './rule-names.ts'

export type Framework = 'react' | 'vue'

/** 一层：规则里用 `name` 指代它，`directories` 是属于这一层的目录（可以有多个别名，如 Vue 的 `views` / `pages`） */
export interface Layer {
  name: string
  directories: readonly string[]
  /** 这一层放什么，一句话：`describeConfig` 原样给出，和文档里分层表的「放什么」一列保持一致 */
  description: string
}

/** 一条分层规则：`from` 层不能引用 `to` 中的任何一层，违规时报 `comment` */
export interface LayerRule {
  from: string
  to: readonly string[]
  /** 违规时的报错，写清楚应该怎么改：AI 会照着报错修改代码 */
  comment: string
}

/** 生成规则时可用的路径正则片段（都已转义，可以直接拼进正则） */
export interface RuleContext {
  /** 源码目录，如 `src`；拼成 `^${root}/` 匹配源码目录下的文件 */
  root: string
  /** 匹配某几层下所有文件的正则，如 `^src/(views|pages)/` */
  layers: (names: readonly string[]) => string
  /** 请求层本地包的目录（`httpPackage` 选项，已去掉开头的 ./ 和结尾的 /，没有转义），如 `packages/http`；没设置时为 undefined */
  httpPackage: string | undefined
}

/** 写约定时可用的路径（给人看的写法，没有转义，不是正则） */
export interface ConventionContext {
  /** 源码目录，如 `src` */
  sourceDirectory: string
  /** 某几层的目录，如 `['src/views/', 'src/pages/']` */
  directories: (names: readonly string[]) => string[]
  /** 请求层本地包的目录（`httpPackage` 选项），如 `packages/http`；没设置时为 undefined */
  httpPackage: string | undefined
}

/**
 * 分层以外的一条目录约定：哪些路径、约定是什么、由哪些规则检查。
 * 规则本身在 `extraRules` 里；这里是把规则合起来讲成一句话，给 `describeConfig` 用
 */
export interface Convention {
  /** 路径的写法，相对运行 depcruise 的目录：目录以 `/` 结尾，可以用 `*`、`<名字>` 表示任意一段，`{a,b}` 表示几种写法都算 */
  paths: readonly string[]
  description: string
  /** 检查这条约定的规则名：这些规则都被关掉时，`describeConfig` 不再给出这条约定 */
  rules: readonly string[]
}

/** 一个框架的预设：层按从上到下排列，依赖只能从上往下；再加上分层以外的规则 */
export interface FrameworkPreset {
  layers: readonly Layer[]
  rules: readonly LayerRule[]
  /** 分层以外的规则（通用依赖卫生、框架特有的约束） */
  extraRules?: (context: RuleContext) => IForbiddenRuleType[]
  /** 分层以外的目录约定（入口、mock、页面文件等），对应 `extraRules` 里的规则 */
  conventions?: (context: ConventionContext) => readonly Convention[]
}

/** `describeConfig` 给出的一层 */
export interface LayerDescription {
  name: string
  /** 属于这一层的目录，相对运行 depcruise 的目录（通常是包根目录），如 `src/views`；有别名时不止一个 */
  directories: string[]
  /** 这一层放什么 */
  description: string
  /** 可以引用的其他层（层名，同层之间总是可以）：没有被生效的分层规则禁止的那些 */
  canImport: string[]
  /**
   * 这一层在配置里改过的分层规则：被 `forbidden` 里的同名规则整条替换，或在 `rules` 里用 `exclude` 加了例外。
   * 改过以后的含义读不出来，`canImport` 仍按原来的规则算，实际以配置为准
   */
  customized?: string[]
}

/** `describeConfig` 给出的一条目录约定：`rules` 里只有还生效的规则 */
export interface ConventionDescription {
  paths: string[]
  description: string
  rules: string[]
}

/** 一份配置讲成数据：用的哪个预设、源码目录、分层表和目录约定 */
export interface ConfigDescription {
  framework: Framework
  /** 源码目录，相对运行 depcruise 的目录（通常是包根目录），如 `src` */
  sourceDirectory: string
  /** 层，从上到下 */
  layers: LayerDescription[]
  /** 分层以外的目录约定 */
  conventions: ConventionDescription[]
  /**
   * 使用方在 `forbidden` 里另加的规则（名字不是预设里的），还生效的那些。它们限制了什么读不出来，
   * `layers` 和 `conventions` 都没有把它们算进去
   */
  extraRules?: string[]
}

/** 规则的级别：`off` 关闭，其余对应 dependency-cruiser 的 severity */
export type RuleLevel = 'off' | 'info' | 'warn' | 'error'

/** 调整一条规则：改级别、追加例外，规则的其余内容沿用包里的定义 */
export interface RuleOverride {
  /** 不写时沿用规则原来的级别 */
  severity?: RuleLevel
  /**
   * 追加的例外（正则），加在内置例外的后面，不会替换它们：
   * - `from`：引用方，即写 import 的文件，如 `'^src/mocks/'`
   * - `to`：被引用的文件或包；`no-unused-files` 报告的文件也在这一侧，如 `'^src/modules/'`
   */
  exclude?: {
    from?: readonly string[]
    to?: readonly string[]
  }
}

/** `rules` 里每条规则的写法：只写级别，或者写对象同时调整级别和例外 */
export type RuleSetting = RuleLevel | RuleOverride

/**
 * `F` 是框架，决定 `rules` 里能写哪些规则名；`Custom` 是 `forbidden` 里追加的规则名，由 defineConfig 自动推断
 */
export interface DefineConfigOptions<
  F extends Framework = Framework,
  Custom extends string = never,
> {
  /** 用哪个框架的预设（目录名、允许的依赖、报错文字和预设里的规则不同），见 `src/frameworks/` */
  framework: F
  /** 被检查的源码目录，相对运行 depcruise 的目录（通常是包根目录），默认 `src` */
  sourceDirectory?: string
  /** 用来解析路径别名（如 `@/`）的 tsconfig，相对运行 depcruise 的目录，默认 `tsconfig.json` */
  tsConfig?: string
  /**
   * 请求层做成本地 workspace 包时，写这个包的目录（相对运行 depcruise 的目录），如 `'packages/http'`。
   * 写了之后：请求库（axios、ky 等）只能在这个包里用，应用代码里一律不能直接引用（`http-client-only-in-api`）；
   * 应用里只有 api 层能引用这个包（`http-package-only-in-api`）。
   * 不写时请求库可以在 api 层和 utils/http 里用，`http-package-only-in-api` 不生效。
   * 规则按包的真实目录匹配（pnpm 的 workspace 包经符号链接解析到这里）：`options` 里打开 `preserveSymlinks`、
   * 或请求包不是 workspace 包而是装在 node_modules 里时，解析结果在 node_modules 下，`http-package-only-in-api` 拦不住
   */
  httpPackage?: string
  /**
   * 按规则名关闭、调整级别或追加例外，规则的其余内容沿用包里的定义：
   * `{ 'views-not-to-other-views': 'off', 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }`。
   * 也可以调整 `forbidden` 里追加的规则；写了不存在的规则名时直接报错。规则名可以用 `ruleNames(framework)` 查看
   */
  rules?: Partial<Record<RuleName<F> | NoInfer<Custom>, RuleSetting>>
  /**
   * 追加的规则。与内置规则同名时整条替换内置规则，用于改规则的匹配条件本身；
   * 只改级别、关闭或加例外请用 `rules`
   */
  forbidden?: (IForbiddenRuleType & { name?: Custom })[]
  /**
   * dependency-cruiser 自己的选项，与内置的选项浅合并：写了哪个字段就整个替换内置的那个字段。
   * 内置值在 `doNotFollow`（node_modules、测试文件、包外的文件）、`tsConfig`、`tsPreCompilationDeps`、`enhancedResolveOptions` 里，
   * 改这几个字段时要自己带上内置值，可以从 `builtInOptions()` 取
   */
  options?: ICruiseOptions
}
