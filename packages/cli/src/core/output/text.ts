/**
 * 文字输出：每一条一行状态，标上来自哪个插件，后面是它的问题和正文。
 * 正文自己分了段（里面有空行）的，和下一项之间也空一行：不然下一项的状态行会贴在它最后一段后面。
 */

import { styleText } from 'node:util'

import type { Outcome } from '../run/outcome.ts'
import type { RegisteredCommand } from '../registry/create.ts'

import { debugDetail } from './error.ts'

type Paint = (format: Parameters<typeof styleText>[0], text: string) => string

/** 中间有空行（末尾的换行不算） */
const SECTIONED = /\n[\t ]*\n[\t ]*\S/u

/** `isColored`：状态行上色（✓ 绿、✗ 和 ! 红，名字加粗，来源变暗）；正文的颜色由插件自己按 `mode.color` 加。`isDebug`：出错的带上堆栈 */
export function formatText(
  command: RegisteredCommand,
  outcomes: Outcome[],
  { isColored, isDebug }: { isColored: boolean; isDebug: boolean },
): string {
  if (outcomes.length === 0) {
    return `${command.name} 还没有子命令：插件在 subcommands.${command.name} 里添加。\n`
  }
  // validateStream: false：要不要上色已经按 Io 判断过了，不让 Node 再去看 process.stdout
  const paint: Paint = (format, text) =>
    isColored ? styleText(format, text, { validateStream: false }) : text
  const blocks = outcomes.map((outcome) => formatOutcome(outcome, paint, isDebug))
  return blocks
    .map((block, index) =>
      index < blocks.length - 1 && SECTIONED.test(block) ? `${block}\n` : block,
    )
    .join('')
}

function formatOutcome(outcome: Outcome, paint: Paint, isDebug: boolean): string {
  const source = `${paint('bold', outcome.name)}${paint('dim', `（${outcome.plugin}）`)}`
  if (outcome.status === 'error') {
    const detail = isDebug ? `\n${debugDetail(outcome.error)}`.trimEnd() : ''
    return `${paint('red', '!')} ${source}出错了\n${indent(outcome.error.message + detail)}\n`
  }
  const { result } = outcome
  // 设了 exitCode 的命令把终端交给过子进程（或被取消了）：输出已经在终端上，不再补一行状态
  const lines =
    result.exitCode === undefined
      ? [`${result.ok ? paint('green', '✓') : paint('red', '✗')} ${source}`]
      : []
  const issues = result.issues ?? []
  for (const issue of issues) {
    // 位置写在前面（同 ESLint、tsc）：接在说明后面时，读起来像说明的最后一个词
    const location =
      issue.file === undefined
        ? ''
        : `${issue.file}${issue.line === undefined ? '' : `:${String(issue.line)}`}  `
    const rule = issue.rule === undefined ? '' : ` [${issue.rule}]`
    lines.push(`  - ${location}${issue.message}${rule}`)
  }
  const text = result.text?.trimEnd() ?? ''
  if (text !== '') lines.push(text)
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')
}
