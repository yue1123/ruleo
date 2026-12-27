/** 三条子命令 `--json` 的 `data`，字段改名、删除是破坏性改动；改了同步 docs/cli/reference.md#deps */

/** 会安装依赖的字段。peerDependencies 不在里面：它是给使用方的范围，升级、提取都不动 */
export const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
] as const

export type DependencyField = (typeof DEPENDENCY_FIELDS)[number]

/** 版本写在哪：某个包的 package.json，或 pnpm-workspace.yaml 的 catalog（默认的那个叫 default） */
export type Place = { package: string; dir: string; field: DependencyField } | { catalog: string }

/** 一处要改的版本 */
export type Change = Place & { from: string; to: string }

/** compatible：不跨大版本；major：跨大版本，要看 changelog；blocked：升了会和别的包或 Node 版本冲突 */
type UpdateStatus = 'blocked' | 'compatible' | 'major'

/**
 * 同一个依赖可能有两条：最新的是大版本，现在的大版本里也有新版本
 */
export interface Update {
  name: string
  /** 升到哪个版本；几处升到的不一样时是最高的那个 */
  latest: string
  status: UpdateStatus
  /** blocked 时才有：谁不允许 */
  reason?: string
  changes: Change[]
}

/**
 * 有新版本、ruleo 不改的一处，和为什么：
 * unrecognized 是版本的写法认不出来（如 `>=1 <3`），不知道升了该怎么写；
 * separate 是写了名字的 catalog，比别处低一个大版本，当成特意分开的；
 * overridden 是 pnpm 的 overrides 固定了装哪个版本，只改这里没有用
 */
export type ManualPlace = Place & {
  range: string
  reason: 'overridden' | 'separate' | 'unrecognized'
}

export interface Manual {
  name: string
  latest: string
  places: ManualPlace[]
}

/** `pnpm ruleo deps list --json` 的 data */
export interface ListData {
  updates: Update[]
  /** 有新版本，要手动改的 */
  manual: Manual[]
  /** pnpm 的 updateConfig.ignoreDependencies，没有查 */
  ignored: string[]
}

/** `pnpm ruleo deps update --json` 的 data */
export interface UpdateData {
  updated: Update[]
  /** `--minor`、`--all` 时跳过的，带原因 */
  blocked: Update[]
}

/** 一个可以提取到默认 catalog 的依赖 */
export interface Candidate {
  name: string
  /** 提取以后 catalog 里写的版本；版本不一致时是最高的那个 */
  range: string
  /** 各处写的版本都一样，提取不改变任何包的版本 */
  consistent: boolean
  /** 默认 catalog 里现在写的版本，没有这一条时没有 */
  catalog?: string
  /** 直接写了版本、要换成 `catalog:` 的地方 */
  uses: { package: string; dir: string; field: DependencyField; range: string }[]
}

/** `pnpm ruleo deps catalog --json` 的 data */
export interface CatalogData {
  extracted: Candidate[]
  /** 还没提取的 */
  candidates: Candidate[]
}
