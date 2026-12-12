/** 文字输出：每一项一行状态，标上来自哪个插件，后面是它的问题和正文 */

import type { Outcome } from '../run/outcome.ts'
import type { RegisteredCommand } from '../registry/create.ts'

export function formatText(command: RegisteredCommand, outcomes: Outcome[]): string {
  if (command.group && outcomes.length === 0) {
    return `${command.name} 里还没有单项：插件在 items.${command.name} 里添加。\n`
  }
  return outcomes.map((outcome) => formatOutcome(outcome)).join('')
}

function formatOutcome(outcome: Outcome): string {
  const source = `${outcome.name}（${outcome.plugin}）`
  if (outcome.status === 'error') {
    return `! ${source}出错了\n${indent(outcome.error.message)}\n`
  }
  const { result } = outcome
  const lines = [`${result.ok ? '✓' : '✗'} ${source}`]
  const issues = result.issues ?? []
  for (const issue of issues) {
    const location =
      issue.file === undefined
        ? ''
        : ` ${issue.file}${issue.line === undefined ? '' : `:${String(issue.line)}`}`
    const rule = issue.rule === undefined ? '' : ` [${issue.rule}]`
    lines.push(`  - ${issue.message}${location}${rule}`)
  }
  const text = result.text?.trimEnd() ?? ''
  if (text !== '') lines.push(text)
  return `${lines.join('\n')}\n`
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')
}
