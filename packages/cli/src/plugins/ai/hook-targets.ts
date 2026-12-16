/**
 * 每个工具的 hook 配置写到哪个文件，以及团队的 hook 按工具、按同意情况分好。
 *
 * - Claude Code、Codex 在 worktree 里也从主检出读，所以写到主检出，几个 worktree 共用一份
 * - 文件已经提交进 git 的不写：条目里有本机的路径，提交上去会带给没同意过的同事
 * - Windows 还不支持：命令前面的标记和判断是按 sh 写的
 */

import path from 'node:path'
import { platform } from 'node:os'

import type { TeamHook } from './hooks.ts'
import type { Desired } from './desired.ts'
import type { ScopeLocation } from './state.ts'
import type { ToolId, HookAnchor } from './tools.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { TOOLS } from './tools.ts'
import { autoSyncTools } from './scopes.ts'
import { approvalsOf } from './approvals.ts'
import { isTracked, mainCheckoutOf } from './git.ts'
import { AUTO_SYNC, renderHook, renderAutoSync } from './hook-file.ts'

/** 往 desired 里填 hook，返回要警告的话 */
export async function addHooks(
  context: Pick<AiContext, 'env' | 'signal'>,
  { location, config }: ConnectedScope,
  { desired, hooks, tools }: { desired: Desired; hooks: TeamHook[]; tools: ToolId[] },
): Promise<string[]> {
  const syncing = new Set(autoSyncTools(config))
  if (hooks.length === 0 && syncing.size === 0) return []
  if (platform() === 'win32') return ['hook 没有写：ruleo 还不支持 Windows 上的 hook。']
  const warnings: string[] = []
  const isApproved = await approvalsOf(config.repo)
  const files = await hookFilesOf(context, location)
  const used = new Set<TeamHook>()
  const candidates = tools
    .map((tool) => ({
      tool,
      file: files(tool),
      wanted: hooks.filter((hook) => hook.tools?.includes(tool) !== false),
    }))
    .filter(({ tool, wanted }) => wanted.length > 0 || syncing.has(tool))
  // 一个工具起一个 git 进程：几个一起查
  const tracked = await Promise.all(
    candidates.map(({ file }) => location.scope === 'workspace' && isTracked(file, context)),
  )
  for (const [index, { tool, file, wanted }] of candidates.entries()) {
    if (tracked[index] === true) {
      warnings.push(
        `想用 hook 和自动同步就把 ${path.relative(location.base, file)} 移出 git（git rm --cached），或用 --scope user 接入：它已经提交进 git，${TOOLS[tool].label} 的 hook 没有写，写进去会把本机的路径带进提交。`,
      )
      continue
    }
    const target = { tool, entries: new Map(), held: new Set<string>() }
    if (syncing.has(tool)) target.entries.set(AUTO_SYNC, renderAutoSync(tool, location.scope))
    for (const hook of wanted) {
      const entry = renderHook(tool, hook)
      const problem = problemOf(tool, hook, entry !== undefined)
      if (problem !== undefined) warnings.push(problem)
      if (entry === undefined || isMatcherMissing(tool, hook)) continue
      if (isApproved({ kind: 'hook', name: hook.name, version: hook.version })) {
        target.entries.set(hook.name, entry)
        used.add(hook)
      } else {
        target.held.add(hook.name)
      }
    }
    if (target.entries.size > 0 || target.held.size > 0) desired.hooks.set(file, target)
  }
  desired.scripts = [...used]
  return warnings
}

/** 写了 matcher、但没写这个工具的：不知道它那里叫什么，不写 */
export function isMatcherMissing(tool: ToolId, { matcher }: TeamHook): boolean {
  return matcher !== undefined && matcher[tool] === undefined
}

/** 这个工具用不了这个 hook 时怎么改；团队用 tools 写明了发给谁的，没写到的不提 */
function problemOf(tool: ToolId, hook: TeamHook, isSupported: boolean): string | undefined {
  const { label } = TOOLS[tool]
  const file = `${hook.origin}/hook.json`
  if (!isSupported) {
    return `在团队仓库的 ${file} 里用 tools 不发给 ${label}：${label} 没有 ${hook.event} 这个事件，没有写 ${hook.name}。`
  }
  if (isMatcherMissing(tool, hook)) {
    return `在团队仓库的 ${file} 的 matcher 里补上 ${tool}，或用 tools 不发给 ${label}：不知道 ${label} 里这个工具叫什么，没有写 ${hook.name}。`
  }
  return undefined
}

/** 给出「工具 → 它的 hook 配置文件」的函数 */
async function hookFilesOf(
  context: Pick<AiContext, 'env' | 'signal'>,
  { scope, base }: ScopeLocation,
): Promise<(tool: ToolId) => string> {
  if (scope === 'user') return (tool) => path.join(base, TOOLS[tool].hooks.user.file)
  const main = await mainCheckoutOf(base, context)
  const anchors: Record<HookAnchor, string> = {
    project: base,
    'main-project': main === undefined ? base : path.join(main.root, main.prefix),
    'main-repository': main?.root ?? base,
  }
  return (tool) => {
    const { anchor, file } = TOOLS[tool].hooks.workspace
    return path.join(anchors[anchor], file)
  }
}
