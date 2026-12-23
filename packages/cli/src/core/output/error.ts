/**
 * 输出报错。CliError 只打印 message（第一行是改法）；其他异常是 CLI 自己的问题，带上堆栈。
 * `--debug` 时把一路的原因和堆栈都打出来；`--json` 时报错也是 stdout 上的一份 JSON。
 */

import type { Paint } from '../status.ts'
import type { Rendered } from './render.ts'
import type { RuleoLinks } from '../../api/context.ts'

import { EXIT_CODE } from './exit-code.ts'
import { statusMark, createPaint } from '../status.ts'
import { CliError, NO_LINKS, bugCommand, reportTarget, documentationUrl } from '../errors.ts'

export interface ErrorFormat {
  json: boolean
  debug: boolean
  /** stderr 上能上色时，前面加上和状态行一样的红色符号；其余时候第一行就是改法本身 */
  isColored?: boolean
  /** ruleo 自己的地址：报错链到的文档接在文档站后面。不给时没有链接 */
  links?: RuleoLinks
}

export function renderError(error: unknown, options: ErrorFormat): Rendered {
  const known = error instanceof CliError ? error : undefined
  const message =
    known?.message ?? (error instanceof Error ? (error.stack ?? error.message) : String(error))
  const detail = options.debug ? debugDetail(known === undefined ? causeOf(error) : error) : ''
  const extras = errorExtras(error, options.links ?? NO_LINKS)
  const exitCode = EXIT_CODE.error
  if (!options.json) {
    const paint = createPaint(options.isColored === true)
    const mark = options.isColored === true ? `${statusMark('error', paint)} ` : ''
    const footer = extras.lines(paint).map((line) => `${line}\n`)
    return { stdout: '', stderr: `${mark}${message}\n${detail}${footer.join('')}`, exitCode }
  }

  const body = {
    ok: false,
    error: {
      code: known?.code ?? 'INTERNAL',
      kind: known?.kind ?? 'internal',
      message,
      ...extras.fields,
      ...(detail !== '' && { detail }),
    },
  }
  return { stdout: `${JSON.stringify(body, undefined, 2)}\n`, stderr: '', exitCode }
}

/** `--json` 的 `error.report`：该找谁。ruleo 的带上整理 issue 的命令 */
type ReportField = { to: 'ruleo'; command: string } | { to: 'plugin'; plugin: string }

/** 接在报错后面的：文字输出里的几行（文档链接在最后一行），`--json` 的 `error` 里多的字段 */
interface ErrorExtras {
  lines: (paint: Paint) => string[]
  fields: { docs?: string; report?: ReportField }
}

/**
 * 第一行仍然是改法（Git 的弹窗只显示第一行），这些都写在后面：先是该找谁，最后一行是文档。
 * `error` 是 CliError 以外的异常时，只有提示没有文档
 */
export function errorExtras(error: unknown, links: RuleoLinks): ErrorExtras {
  const known = error instanceof CliError ? error : undefined
  const url = documentationUrl(known, links)
  const target = reportTarget(error)
  const report: ReportField | undefined =
    target?.to === 'ruleo' ? { to: 'ruleo', command: bugCommand() } : target
  return {
    lines: (paint) => [
      ...(report === undefined ? [] : [reportLine(report)]),
      ...(url === undefined ? [] : [`${paint('dim', '文档：')}${url}`]),
    ],
    fields: { ...(url !== undefined && { docs: url }), ...(report !== undefined && { report }) },
  }
}

function reportLine(report: ReportField): string {
  return report.to === 'ruleo'
    ? `这多半是 ruleo 自己的问题：运行 ${report.command} 把它整理成 issue。`
    : `这是插件「${report.plugin}」出的错，请联系它的维护者。`
}

function causeOf(error: unknown): unknown {
  return error instanceof Error ? error.cause : undefined
}

/** `--debug` 时接在报错后面的：从 error 开始沿着 cause 往下，每一层的堆栈 */
export function debugDetail(error: unknown): string {
  const lines: string[] = []
  const seen = new Set<unknown>()
  for (
    let current = error;
    current !== undefined && !seen.has(current);
    current = causeOf(current)
  ) {
    seen.add(current)
    const stack = current instanceof Error ? (current.stack ?? current.message) : String(current)
    lines.push(lines.length === 0 ? `\n堆栈：\n${stack}` : `\n原因：\n${stack}`)
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`
}
