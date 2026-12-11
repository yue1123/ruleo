/**
 * 发现程序各模块共用的类型。
 */

/**
 * 脚本按「实际做了什么」分成的类别，决定它在 turbo 里该怎么配：
 * - `check`：只做检查、不产出文件（lint、typecheck、单测），值得缓存
 * - `build`：产出文件（构建），值得缓存，但必须写 `outputs`，否则命中缓存时文件不会恢复
 * - `persistent`：一直运行（开发服务器、监听模式），不缓存，要写 `persistent: true`
 * - `side-effect`：修改源码或有外部副作用（自动修复、部署、删除文件），不能缓存
 * - `unknown`：看不出来（自定义脚本、不认识的工具），需要人判断
 * - `skip`：不归 turbo 管（调度其他脚本的入口、包管理器的生命周期脚本、配置里写了 ignore）
 */
export type Category = 'build' | 'check' | 'persistent' | 'side-effect' | 'skip' | 'unknown'

/** 一个脚本（或脚本里的一段命令）的判断结果 */
export interface Classification {
  category: Category
  /** `build` 的产出，相对包目录的 glob（如 `dist/**`） */
  outputs: string[]
  /** 判断依据，每条是「`命令`：说明」 */
  reasons: string[]
}

/** turbo 最终生效的任务配置（`turbo run --dry=json` 的 `resolvedTaskDefinition`） */
export interface DeclaredTask {
  cache: boolean
  outputs: string[]
  persistent: boolean
}

/**
 * 脚本的结论：
 * - `suggest`：值得放进 turbo，但还没声明
 * - `suspicious`：已经声明，但配置和脚本实际做的事对不上
 * - `unknown`：没声明，也看不出该怎么配，需要人判断
 * - `ok`：不需要改动
 * - `skip`：不归 turbo 管
 */
export type Verdict = 'ok' | 'skip' | 'suggest' | 'suspicious' | 'unknown'

export interface ScriptReport {
  classification: Classification
  command: string
  /** turbo 里已经生效的配置；没声明时没有这一项 */
  declared?: DeclaredTask
  /** 包目录，相对仓库根目录（根目录是空字符串） */
  directory: string
  /** 包名，根目录是 `//`（与 turbo 一致） */
  package: string
  /** `suspicious` / `unknown` 的具体问题 */
  problem?: string
  script: string
  verdict: Verdict
}

/** 一处改法：往某个文件里写什么 */
export interface Fix {
  /** 文件路径，相对仓库根目录 */
  file: string
  /** 文件还不存在，需要新建 */
  create: boolean
  /** 对应哪一类结论 */
  for: Verdict
  /** 要写进去的内容：turbo.json 是 `tasks` 下的键，package.json 是 `turboDiscover.scripts` 下的键 */
  entries: Record<string, unknown>
  kind: 'package-json' | 'turbo-json'
  /** 补充说明（比如同名脚本冲突） */
  notes: string[]
}

export interface DiscoverResult {
  fixes: Fix[]
  /** 扫描到的包数（含根目录） */
  packageCount: number
  /** 仓库根目录（绝对路径） */
  root: string
  scripts: ScriptReport[]
}
