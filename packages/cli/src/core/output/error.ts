/**
 * 输出报错。CliError 只打印 message（第一行是改法）；其他异常是 CLI 自己的问题，带上堆栈。
 * `--debug` 时把一路的原因和堆栈都打出来；`--json` 时报错也是 stdout 上的一份 JSON。
 */

import type { Links } from '../errors.ts'
import type { Paint } from '../status.ts'
import type { Rendered } from './render.ts'

import { EXIT_CODE } from './exit-code.ts'
import { statusMark, createPaint } from '../status.ts'
import { CliError, NO_LINKS, documentationUrl } from '../errors.ts'

export interface ErrorFormat {
  json: boolean
  debug: boolean
  /** stderr 上能上色时，前面加上和状态行一样的红色符号；其余时候第一行就是改法本身 */
  isColored?: boolean
  /** ruleo 自己的地址：报错链到的文档接在文档站后面。不给时没有链接 */
  links?: Links
}

export function renderError(error: unknown, options: ErrorFormat): Rendered {
  const known = error instanceof CliError ? error : undefined
  const message =
    known?.message ?? (error instanceof Error ? (error.stack ?? error.message) : String(error))
  const detail = options.debug ? debugDetail(known === undefined ? causeOf(error) : error) : ''
  const extras = errorExtras(known, options.links ?? NO_LINKS)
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

/** 接在报错后面的：文字输出里的几行（文档链接在最后一行），`--json` 的 `error` 里多的字段 */
export interface ErrorExtras {
  lines: (paint: Paint) => string[]
  fields: { docs?: string }
}

/**
 * 第一行仍然是改法（Git 的弹窗只显示第一行），这些都写在后面。
 * `error` 是 undefined 时是 CliError 以外的异常
 */
export function errorExtras(error: CliError | undefined, links: Links): ErrorExtras {
  const url = documentationUrl(error, links)
  return {
    lines: (paint) => (url === undefined ? [] : [`${paint('dim', '文档：')}${url}`]),
    fields: url === undefined ? {} : { docs: url },
  }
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
