/**
 * 结果 → ruleo 的 Result：`--json` 的 data（types.ts）、文字正文、要人处理的 issues（第一句是改法）。
 *
 * 退出码：pull、uninstall 只有文件读不出来、区域标记坏了才算没通过（你改过的、不是 ruleo 写的只提示，照 teamai）；
 * status 有没同步的改动也不通过，agent 和脚本能据此决定要不要 pull。
 */

import path from 'node:path'
import { homedir } from 'node:os'

import type { Pin } from './git.ts'
import type { Paint } from './paint.ts'
import type { Change } from './plan.ts'
import type { Scope } from './tools.ts'
import type { Mode, Issue, Result } from '../../index.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'
import type { AiJson, AiScopeJson, AiChangeJson } from './types.ts'

import { TOOLS } from './tools.ts'
import { painter } from './paint.ts'
import { revisionOf } from './git.ts'
import { visible } from './visible.ts'
import { shellWord } from './shell.ts'
import { AUTO_SYNC } from './hook-file.ts'
import { describeScope } from './scopes.ts'
import { teamRepositoryOf } from './state.ts'
import { RULES_BLOCK_END, RULES_BLOCK_START } from './rules.ts'

/** 和 `--json` 的形状一样，只是 changes 还是绝对路径 */
export type ScopeReport = Omit<AiScopeJson, 'changes'> & { changes: Change[] }

export type Report = Omit<AiJson, 'scopes'> & { scopes: ScopeReport[] }

/** 要写文件的几种结果：做完的说法、只看不改时的说法、颜色 */
const VERBS: Partial<
  Record<
    AiChangeJson['action'],
    { done: string; planned: string; color: 'green' | 'red' | 'yellow' }
  >
> = {
  add: { done: '新增', planned: '要新增', color: 'green' },
  update: { done: '更新', planned: '要更新', color: 'yellow' },
  remove: { done: '删除', planned: '要删除', color: 'red' },
}

const PROBLEMS = new Set(['malformed', 'unreadable'])

/** workspace 相对项目根目录，user 写成 ~/… */
function display(scope: Scope, base: string, file: string): string {
  const relative = path.relative(base, file).split(path.sep).join('/')
  // 主检出里的文件（当前项目是 worktree）
  if (relative.startsWith('../')) return file
  if (scope === 'user' && base === homedir()) return `~/${relative}`
  return relative
}

function changeJson(report: ScopeReport, change: Change): AiChangeJson {
  return {
    action: change.action,
    kind: change.kind,
    path: display(report.scope, report.base, change.file),
    ...(change.name !== undefined && { name: change.name }),
    tools: change.tools,
    ...(change.orphaned === true && { orphaned: true }),
    ...(change.reason !== undefined && { reason: change.reason }),
    ...(change.isOutdated === true && { outdated: true }),
  }
}

export function toResult(report: Report, mode: Mode): Result {
  const data: AiJson = {
    ...report,
    scopes: report.scopes.map(({ rev, pin, ...scope }) => ({
      ...scope,
      ...(rev !== undefined && { rev }),
      ...(pin !== undefined && { pin }),
      changes: scope.changes.map((change) => changeJson(scope, change)),
    })),
  }
  const changes = data.scopes.flatMap((scope) => scope.changes)
  const hasProblem = changes.some((change) => PROBLEMS.has(change.action))
  const isPending = changes.some((change) => VERBS[change.action] !== undefined)
  const isOk = report.action === 'status' ? !hasProblem && !isPending : !hasProblem
  const issues: Issue[] = []
  for (const change of changes) {
    const message = messageOf(change, report.action)
    if (message !== undefined) issues.push({ message, file: change.path })
  }
  if (mode.json) return { ok: isOk, data, issues }
  const text = data.scopes.map((scope) => scopeText(scope, report, mode)).join('\n\n')
  return { ok: isOk, data, issues, text }
}

/** 只改了 ruleo 自己的设置、没有写工具文件的子命令：给出改完以后的设置 */
export async function settingsResult(
  action: 'init' | 'pin' | 'unpin',
  scope: ConnectedScope,
  context: Pick<AiContext, 'env' | 'mode' | 'signal'>,
): Promise<Result> {
  const rev = await revisionOf(teamRepositoryOf(scope.location), context)
  const scopes = [{ ...describeScope(scope, rev), changes: [] }]
  return toResult({ action, dryRun: false, scopes }, context.mode)
}

/** 这一处要人处理时的说明（第一句是改法）；不用处理时 undefined */
function messageOf(change: AiChangeJson, action: AiJson['action']): string | undefined {
  const retry = action === 'uninstall' ? 'pnpm ruleo ai uninstall' : 'pnpm ruleo ai pull'
  const isEntry = change.kind === 'mcp' || change.kind === 'hook'
  const label = change.kind === 'hook' ? 'hook' : 'MCP 条目'
  const entry = isEntry ? `${label} ${change.name ?? ''}` : '这个文件'
  switch (change.action) {
    case 'keep': {
      if (action === 'uninstall') {
        return `不用了就自己删掉（或加 --force）：你改过${entry}，ruleo 没有删它。`
      }
      if (change.orphaned === true) {
        return `不用了就自己删掉：团队仓库里已经没有${entry}，但你改过它，ruleo 留下了，以后归你管。`
      }
      return `要用团队的版本就删掉${entry}后重新运行 ${retry}（或加 --force）：你改过它，ruleo 没有覆盖。`
    }
    case 'skip': {
      if (change.reason !== undefined) {
        return `移走占着位置的东西后重新运行 ${retry}：${change.reason}，没有写这个文件。`
      }
      return `改名或移走${entry}后重新运行 ${retry}（或加 --force 覆盖）：同名的${isEntry ? '条目' : '文件'}不是 ruleo 写的。`
    }
    case 'deferred':
    case 'unapproved': {
      return heldMessage(change)
    }
    case 'malformed': {
      return `手动修好或删掉 ${RULES_BLOCK_START} / ${RULES_BLOCK_END} 后重新运行 ${retry}：这两个标记不成对，ruleo 没有改这个文件。`
    }
    case 'unreadable': {
      return `修好这个文件${change.kind === 'rules-block' ? '' : `的 ${change.path.endsWith('.toml') ? 'TOML' : 'JSON'}`} 后重新运行 ${retry}：读不出来（${change.reason ?? ''}），ruleo 没有改它。`
    }
    default: {
      return undefined
    }
  }
}

/** 团队有、这次故意没写的：要使用者自己看过 */
function heldMessage({ action, kind, name = '', outdated }: AiChangeJson): string {
  if (action === 'deferred') {
    return `运行 pnpm ruleo ai pull 写进去：自动同步不写新增的、改过的本地 MCP 服务（${name}），它会在你的机器上执行命令。`
  }
  if (kind === 'skill') {
    const state = outdated === true ? '内容变了，在用的还是原来的版本' : '你还没有同意，没有写'
    return `运行 pnpm ruleo ai approve ${visible(shellWord(`skill:${name}`))} 看过内容再同意：团队的 skill ${visible(name)} 里有会自动执行的内容，${state}。`
  }
  const state = outdated === true ? '内容变了，在用的还是你同意过的旧版本' : '你还没有同意'
  return `运行 pnpm ruleo ai approve ${name} 看过内容再同意：团队的 hook ${name} ${state}。`
}

/** 改的是文件里的哪一部分：写明白，免得以为整个文件被新增或删掉；整个文件时是空的 */
function partOf(change: AiChangeJson): string {
  if (change.kind === 'rules-block') return ' 里的团队规则'
  if (change.name === undefined) return ''
  if (change.name === AUTO_SYNC) return ' 里的自动同步'
  return change.kind === 'hook' ? ` 里的 hook ${change.name}` : ` ${change.name}`
}

/** 汇总里「N 处」前面的说法 */
function summaryVerb({ action, dryRun }: Report): string {
  if (!dryRun) return '改了'
  return action === 'uninstall' ? '要撤回' : '还差'
}

/** 只改 ruleo 自己的设置、不写工具文件的子命令：接下来做什么 */
const NEXT_STEPS: Partial<Record<AiJson['action'], string>> = {
  init: '接入了。运行 pnpm ruleo ai pull 把团队的内容写进上面这些工具。',
  pin: '固定好了。运行 pnpm ruleo ai pull 换成这个版本的内容。',
  role: '运行 pnpm ruleo ai pull 按选的角色同步。',
  unpin: '解除了固定。运行 pnpm ruleo ai pull 换成默认分支的内容。',
}

/** 选了哪些角色；团队仓库里没有角色时不提。`isListing`（不带参数的 ai role）：选过了也列出还有哪些 */
function rolesText(
  { roles, availableRoles = [] }: AiScopeJson,
  isListing: boolean,
): string | undefined {
  if (roles.length > 0) {
    const others = isListing ? availableRoles.filter((role) => !roles.includes(role)) : []
    return `${roles.join('、')}${others.length === 0 ? '' : `（还可以选 ${others.join('、')}）`}`
  }
  if (availableRoles.length === 0) return undefined
  return `没选（有 ${availableRoles.join('、')}，运行 pnpm ruleo ai role <角色> 选）`
}

const PIN_KINDS: Record<Pin['kind'], string> = { branch: '分支', commit: '提交', tag: 'tag' }

function pinText({ pin }: AiScopeJson): string {
  return pin === undefined ? '' : `（固定在 ${PIN_KINDS[pin.kind]} ${pin.ref}）`
}

/** 这个范围现在的设置：团队仓库、工具、角色…… */
function scopeLines(scope: AiScopeJson, { action, dryRun }: Report, paint: Paint): string[] {
  const where =
    scope.scope === 'user' ? '家目录（--scope user）' : `项目 ${scope.base}（--scope workspace）`
  const tools = scope.tools.map((tool) => TOOLS[tool].label).join('、')
  const lines = [
    `${where}`,
    `  团队仓库 ${scope.repo}${scope.rev === undefined ? '' : paint('dim', ` @ ${scope.rev}`)}${pinText(scope)}`,
    `  工具 ${tools === '' ? '（没有装任何支持的工具）' : tools}`,
  ]
  if (scope.missingTools.length > 0) {
    lines.push(`  没装、跳过 ${scope.missingTools.map((tool) => TOOLS[tool].label).join('、')}`)
  }
  if (scope.autoSync.length > 0) {
    lines.push(`  自动同步 ${scope.autoSync.map((tool) => TOOLS[tool].label).join('、')}`)
  } else if (action === 'auto-sync') {
    lines.push('  自动同步 关着')
  }
  const roles = rolesText(scope, action === 'role' && dryRun)
  if (roles !== undefined) lines.push(`  角色 ${roles}`)
  const shadowed = scope.shadowed ?? []
  for (const { skipped, used } of shadowed) {
    lines.push(`  同名、没有用 ${skipped}（用的是 ${used}）`)
  }
  if (scope.excludedTools.length > 0) {
    lines.push(
      `  卸载了、不同步 ${scope.excludedTools.map((tool) => TOOLS[tool].label).join('、')}`,
    )
  }
  return lines
}

function scopeText(scope: AiScopeJson, report: Report, mode: Mode): string {
  const paint = painter(mode)
  const { changes } = scope
  const lines = scopeLines(scope, report, paint)
  // 只是看有哪些角色、开着哪些，或者本来就是这样
  const isShown =
    (report.action === 'role' && report.dryRun) ||
    (report.action === 'auto-sync' && changes.length === 0)
  if (isShown) return lines.join('\n')
  const next = NEXT_STEPS[report.action]
  if (next !== undefined) {
    lines.push('', next)
    return lines.join('\n')
  }
  const pending = changes.flatMap((change) => {
    const verb = VERBS[change.action]
    if (verb === undefined) return []
    const label = paint(verb.color, report.dryRun ? verb.planned : verb.done)
    return `  ${label} ${change.path}${partOf(change)}`
  })
  lines.push(...pending)
  const current = changes.filter((change) => change.action === 'current').length
  const summary =
    pending.length === 0
      ? report.action === 'uninstall'
        ? '没有要撤回的内容'
        : `已经是最新的（${String(current)} 处）`
      : `${summaryVerb(report)} ${String(pending.length)} 处${current > 0 ? `，${String(current)} 处已经是最新的` : ''}`
  lines.push(`  ${summary}`)
  if (report.action === 'status' && pending.length > 0)
    lines.push('', '运行 pnpm ruleo ai pull 同步。')
  if (report.dryRun && report.action !== 'status') lines.push('', '（--dry-run：没有改任何文件）')
  return lines.join('\n')
}
