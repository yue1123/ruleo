/**
 * `pnpm ruleo info --json` 里每个单项的 `data`。字段改名、删除对读这份 JSON 的脚本和 agent 是破坏性改动；
 * 改了同步 docs/reference/ruleo.md 的字段表。
 */

/** 按依赖认出来的框架 */
export type Framework = 'vue' | 'react'

/** `info.project` 的 data */
export interface ProjectInfo {
  /** 仓库里除了根目录还有别的包 */
  monorepo: boolean
  /** 根目录有 turbo.json（或 turbo.jsonc） */
  turbo: boolean
  /** 根目录 package.json 的 packageManager，如 `pnpm@10.18.1` */
  packageManager?: string
  /** 根目录 package.json 的 engines.node */
  node?: string
  /** 所有包，根目录排第一个 */
  packages: PackageInfo[]
}

interface PackageInfo {
  name: string
  /** 相对仓库根目录，根目录是 `.` */
  dir: string
  /** `dependencies` / `peerDependencies` 里有 vue 或 react；都没有、或两个都有时不写 */
  framework?: Framework
  /** package.json 里的脚本名 */
  scripts: string[]
}

/** `info.layers` 的 data */
export interface LayersInfo {
  /** 没有包配了依赖检查时写着原因，此时 `packages` 是空的 */
  skipped?: string
  /** 配了依赖检查、读得出分层的包，每个一张分层表 */
  packages: PackageLayers[]
  /** 配了依赖检查、但读不出分层的包（配置不是共享包的 `defineConfig` 生成的）；没有时不写 */
  unreadable?: UnreadablePackage[]
}

interface UnreadablePackage {
  name: string
  /** 相对仓库根目录，根目录是 `.` */
  dir: string
  /** 配置文件，相对包目录 */
  config: string
  /** 为什么读不出来 */
  reason: string
}

export interface PackageLayers {
  name: string
  /** 相对仓库根目录，根目录是 `.` */
  dir: string
  /** 读的是哪个配置文件，相对包目录：默认的文件名，或 depcruise 脚本里 `--config` 指的那个 */
  config: string
  /** `@ruleo/depcruise-config` 的预设名，现在有 `vue`、`react` */
  framework: string
  /** 源码目录，相对包目录 */
  sourceDirectory: string
  /** 层，从上到下：依赖只能从上往下，具体能引用谁看 `canImport` */
  layers: LayerInfo[]
  /** 分层以外的目录约定 */
  conventions: ConventionInfo[]
  /** 项目在配置的 `forbidden` 里另加的规则（预设里没有的）：限制了什么读不出来，上面两项没有算进去；没有时不写 */
  extraRules?: string[]
}

export interface LayerInfo {
  name: string
  /** 属于这一层的目录（有别名时不止一个），以及它在项目里建了没有 */
  directories: { path: string; exists: boolean }[]
  /** 这一层放什么 */
  description: string
  /** 可以引用的其他层（层名）；同层之间总是可以 */
  canImport: string[]
  /** 这一层在配置里改过的分层规则（整条替换，或加了 `exclude` 例外）：`canImport` 仍按原来的规则算，实际以配置为准 */
  customized?: string[]
}

interface ConventionInfo {
  /** 相对包目录：目录以 `/` 结尾，`*`、`<名字>` 表示任意一段；入口文件写的是包里实际有的那个 */
  paths: string[]
  description: string
  /** 检查这条约定的依赖检查规则 */
  rules: string[]
}
