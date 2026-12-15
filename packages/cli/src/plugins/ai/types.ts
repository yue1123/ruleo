/** `pnpm ruleo ai --json` 里 `data` 的形状：改字段要同步 docs/reference/ruleo.md 的 ai 一节 */

import type { Pin } from './git.ts'
import type { Scope, ToolId } from './tools.ts'
import type { ChangeKind, ChangeAction } from './sync.ts'

export interface AiChangeJson {
  /**
   * add / update / remove：新增、更新、删除（status 和 --dry-run 时是会做的）；current：已经是最新的；
   * keep：你改过，没有覆盖；skip：同名的不是 ruleo 写的，没有动；malformed：区域的标记坏了；unreadable：文件读不出来
   */
  action: ChangeAction
  /** file：规则或 skill 的一个文件；mcp：MCP 配置里的一个条目；rules-block：AGENTS.md 里的规则区域 */
  kind: ChangeKind
  /** workspace 相对项目根目录，user 以 `~/` 开头 */
  path: string
  /** MCP 条目的名字 */
  name?: string
  tools: ToolId[]
  /** keep 时：团队仓库里已经没有它了，以后归你管 */
  orphaned?: boolean
  reason?: string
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
  /** 选了哪些角色，先选的优先 */
  roles: string[]
  /** 团队仓库里有哪些角色；uninstall 不读团队仓库，没有这一项 */
  availableRoles?: string[]
  /** 因为同名没有用的，和用了哪一份（都是团队仓库里的位置）；uninstall 没有 */
  shadowed?: ShadowedJson[]
  changes: AiChangeJson[]
}

export interface AiJson {
  action: 'init' | 'install' | 'pin' | 'pull' | 'role' | 'status' | 'uninstall' | 'unpin'
  /** 只看不改：status，或写了 --dry-run */
  dryRun: boolean
  /** install、uninstall 只处理了这些工具；全部卸载时没有 */
  only?: ToolId[]
  scopes: AiScopeJson[]
}
