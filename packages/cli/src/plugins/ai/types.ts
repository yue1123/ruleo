/** `pnpm ruleo ai --json` 里 `data` 的形状：改字段要同步 docs/reference/ruleo.md 的 ai 一节 */

import type { Pin } from './git.ts'
import type { Scope, ToolId } from './tools.ts'
import type { ChangeKind, ChangeAction } from './plan.ts'

export interface AiChangeJson {
  /**
   * add / update / remove：新增、更新、删除（status 和 --dry-run 时是会做的）；current：已经是最新的；
   * deferred：自动同步没有写，等你自己 pull（只在 pull --background 时有）；
   * unapproved：团队的 hook、会自动执行的 skill 你还没同意，没有写；
   * keep：你改过，没有覆盖；skip：同名的不是 ruleo 写的，没有动；malformed：区域的标记坏了；unreadable：文件读不出来
   */
  action: ChangeAction
  /** file：规则或 skill 的一个文件；skill：一个还没同意的 skill（path 是它的目录）；mcp：MCP 配置里的一个条目；hook：hook 配置里的一个条目；rules-block：AGENTS.md 里的规则区域 */
  kind: ChangeKind
  /** workspace 相对项目根目录（写在主检出里的 hook 配置是绝对路径），user 以 `~/` 开头 */
  path: string
  /** MCP 条目、hook、skill 的名字 */
  name?: string
  tools: ToolId[]
  /** keep 时：团队仓库里已经没有它了，以后归你管 */
  orphaned?: boolean
  reason?: string
  /** unapproved 时：工具里现在用的是旧版本 */
  outdated?: boolean
}

export interface ShadowedJson {
  skipped: string
  used: string
}

export interface AiScopeJson {
  scope: Scope
  /** 写进去的位置：项目根目录或家目录 */
  base: string
  /** 团队仓库 */
  repo: string
  /** 团队仓库当前的提交 */
  rev?: string
  /** 固定在哪个版本；跟着默认分支时没有 */
  pin?: Pin
  /** 这次同步给了哪些工具（选中的、并且装了的） */
  tools: ToolId[]
  /** init 时选了、但机器上没装的工具 */
  missingTools: ToolId[]
  /** 单独卸载过、不再同步的工具 */
  excludedTools: ToolId[]
  /** 哪些工具会话开始时自动同步：打开了，hook 也写进去了 */
  autoSync: ToolId[]
  /** 打开了、但 hook 没写进去的，不会触发：配置文件提交进了 git、在 Windows 上 */
  autoSyncInactive: ToolId[]
  /** 选了哪些角色，先选的优先 */
  roles: string[]
  /** 团队仓库里有哪些角色；uninstall 不读团队仓库，没有这一项 */
  availableRoles?: string[]
  /** 因为同名没有用的，和用了哪一份（都是团队仓库里的位置）；uninstall 没有 */
  shadowed?: ShadowedJson[]
  changes: AiChangeJson[]
}

interface ApprovalJson {
  name: string
  /** 由内容算出来的版本 */
  version: string
  approved: boolean
}

export interface PushJson {
  /** 合并到团队仓库的哪个分支 */
  target: string
  /** 推成了哪个新分支、哪个提交；没有推时没有 */
  branch?: string
  commit?: string
  /** 建合并请求的网页；认不出平台时没有 */
  url?: string
  files: {
    /** 本地的位置，写法和 changes 的 path 一样 */
    path: string
    /** 在团队仓库里的位置 */
    origin: string
    action: 'add' | 'update'
  }[]
}

export interface AiJson {
  action:
    | 'approve'
    | 'auto-sync'
    | 'init'
    | 'install'
    | 'pin'
    | 'pull'
    | 'push'
    | 'role'
    | 'status'
    | 'uninstall'
    | 'unpin'
  /** 只看不改：status，或写了 --dry-run */
  dryRun: boolean
  /** install、uninstall 只处理了这些工具；全部卸载时没有 */
  only?: ToolId[]
  scopes: AiScopeJson[]
  /** push 推了什么；别的子命令没有 */
  push?: PushJson
  /** approve 处理了哪些 hook、skill；别的子命令没有 */
  hooks?: ApprovalJson[]
  skills?: ApprovalJson[]
}
