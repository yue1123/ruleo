/**
 * 结果 → ruleo 的 Result：`--json` 的 data（types.ts）、文字正文、要人处理的 issues（第一句是改法）。
 *
 * 退出码：pull、uninstall 只有文件读不出来、区域标记坏了才算没通过（你改过的、不是 ruleo 写的只提示，照 teamai）；
 * status 有没同步的改动也不通过，agent 和脚本能据此决定要不要 pull。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { styleText } from 'node:util'

import type { Change } from './sync.ts'
import type { Scope, ToolId } from './tools.ts'
import type { AiJson, AiChangeJson } from './types.ts'
import type { Mode, Issue, Result } from '../../index.ts'

import { TOOLS } from './tools.ts'
import { RULES_BLOCK_END, RULES_BLOCK_START } from './rules.ts'

export interface ScopeReport {
  scope: Scope
  base: string
  repo: string
  rev?: string
  tools: ToolId[]
  missingTools: ToolId[]
  changes: Change[]
}

export interface Report {
  action: AiJson['action']
  dryRun: boolean
  scopes: ScopeReport[]
}

const PENDING = new Set(['add', 'update', 'remove'])
const PROBLEMS = new Set(['malformed', 'unreadable'])

/** workspace 相对项目根目录，user 写成 ~/… */
function display(scope: Scope, base: string, file: string): string {
  const relative = path.relative(base, file).split(path.sep).join('/')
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
  }
}

export function toResult(report: Report, mode: Mode): Result {
  const data: AiJson = {
    action: report.action,
    dryRun: report.dryRun,
    scopes: report.scopes.map((scope) => ({
      scope: scope.scope,
      base: scope.base,
      repo: scope.repo,
      ...(scope.rev !== undefined && { rev: scope.rev }),
      tools: scope.tools,
      missingTools: scope.missingTools,
      changes: scope.changes.map((change) => changeJson(scope, change)),
    })),
  }
  const changes = data.scopes.flatMap((scope) => scope.changes)
  const hasProblem = changes.some((change) => PROBLEMS.has(change.action))
  const isPending = changes.some((change) => PENDING.has(change.action))
  const isOk = report.action === 'status' ? !hasProblem && !isPending : !hasProblem
  const issues = changes.flatMap((change) => issueOf(change, report.action))
  if (mode.json) return { ok: isOk, data, issues }
  return {
    ok: isOk,
    data,
    issues,
    text: report.scopes
      .map((scope, index) => scopeText(scope, data.scopes[index]?.changes ?? [], report, mode))
      .join('\n\n'),
  }
}

function issueOf(change: AiChangeJson, action: AiJson['action']): Issue[] {
  const retry = action === 'uninstall' ? 'pnpm ruleo ai uninstall' : 'pnpm ruleo ai pull'
  const entry = change.name === undefined ? '这个文件' : `MCP 条目 ${change.name}`
  switch (change.action) {
    case 'keep': {
      if (action === 'uninstall') {
        return [
          {
            message: `不用了就自己删掉（或加 --force）：你改过${entry}，ruleo 没有删它。`,
            file: change.path,
          },
        ]
      }
      if (change.orphaned === true) {
        return [
          {
            message: `不用了就自己删掉：团队仓库里已经没有${entry}，但你改过它，ruleo 留下了，以后归你管。`,
            file: change.path,
          },
        ]
      }
      return [
        {
          message: `要用团队的版本就删掉${entry}后重新运行 ${retry}（或加 --force）：你改过它，ruleo 没有覆盖。`,
          file: change.path,
        },
      ]
    }
    case 'skip': {
      return [
        {
          message: `改名或移走${entry}后重新运行 ${retry}（或加 --force 覆盖）：同名的${change.name === undefined ? '文件' : '条目'}不是 ruleo 写的。`,
          file: change.path,
        },
      ]
    }
    case 'malformed': {
      return [
        {
          message: `手动修好或删掉 ${RULES_BLOCK_START} / ${RULES_BLOCK_END} 后重新运行 ${retry}：这两个标记不成对，ruleo 没有改这个文件。`,
          file: change.path,
        },
      ]
    }
    case 'unreadable': {
      return [
        {
          message: `修好这个文件的 JSON 后重新运行 ${retry}：读不出来（${change.reason ?? ''}），ruleo 没有改它。`,
          file: change.path,
        },
      ]
    }
    default: {
      return []
    }
  }
}

const VERBS: Partial<Record<AiChangeJson['action'], [done: string, planned: string]>> = {
  add: ['新增', '要新增'],
  update: ['更新', '要更新'],
  remove: ['删除', '要删除'],
}

function scopeText(
  scope: ScopeReport,
  changes: AiChangeJson[],
  report: Report,
  mode: Mode,
): string {
  const dim = (text: string) =>
    mode.color ? styleText('dim', text, { validateStream: false }) : text
  const color = (format: 'green' | 'red' | 'yellow', text: string) =>
    mode.color ? styleText(format, text, { validateStream: false }) : text
  const where =
    scope.scope === 'user' ? '家目录（--scope user）' : `项目 ${scope.base}（--scope workspace）`
  const tools = scope.tools.map((tool) => TOOLS[tool].label).join('、')
  const lines = [
    `${where}`,
    `  团队仓库 ${scope.repo}${scope.rev === undefined ? '' : dim(` @ ${scope.rev}`)}`,
    `  工具 ${tools === '' ? '（没有装任何支持的工具）' : tools}`,
  ]
  if (scope.missingTools.length > 0) {
    lines.push(`  没装、跳过 ${scope.missingTools.map((tool) => TOOLS[tool].label).join('、')}`)
  }
  if (report.action === 'init') {
    lines.push('', '接入了。运行 pnpm ruleo ai pull 把 rules、skills 和 MCP 写进上面这些工具。')
    return lines.join('\n')
  }
  const pending = changes.filter((change) => VERBS[change.action] !== undefined)
  const paint = { add: 'green', update: 'yellow', remove: 'red' } as const
  for (const change of pending) {
    const [done, planned] = VERBS[change.action] ?? ['', '']
    const label = color(paint[change.action as keyof typeof paint], report.dryRun ? planned : done)
    const name = change.name === undefined ? '' : ` ${change.name}`
    lines.push(`  ${label} ${change.path}${name}`)
  }
  const current = changes.filter((change) => change.action === 'current').length
  const summary =
    pending.length === 0
      ? report.action === 'uninstall'
        ? '没有要撤回的内容'
        : `已经是最新的（${String(current)} 处）`
      : `${report.dryRun ? '还差' : '改了'} ${String(pending.length)} 处${current > 0 ? `，${String(current)} 处已经是最新的` : ''}`
  lines.push(`  ${summary}`)
  if (report.action === 'status' && pending.length > 0)
    lines.push('', '运行 pnpm ruleo ai pull 同步。')
  if (report.dryRun && report.action !== 'status') lines.push('', '（--dry-run：没有改任何文件）')
  return lines.join('\n')
}
