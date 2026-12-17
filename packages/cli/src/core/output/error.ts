/**
 * 输出报错。CliError 只打印 message（第一行是改法）；其他异常是 CLI 自己的问题，带上堆栈。
 * `--debug` 时把一路的原因和堆栈都打出来；`--json` 时报错也是 stdout 上的一份 JSON。
 */

import type { Rendered } from './render.ts'

import { CliError } from '../errors.ts'
import { EXIT_CODE } from './exit-code.ts'
import { statusMark, createPaint } from '../status.ts'

/** `isColored`：stderr 上能上色时，前面加上和状态行一样的红色符号；其余时候第一行就是改法本身 */
export function renderError(
  error: unknown,
  options: { json: boolean; debug: boolean; isColored?: boolean },
): Rendered {
  const known = error instanceof CliError ? error : undefined
  const message =
    known?.message ?? (error instanceof Error ? (error.stack ?? error.message) : String(error))
  const detail = options.debug ? debugDetail(known === undefined ? causeOf(error) : error) : ''
  const exitCode = EXIT_CODE.error
  if (!options.json) {
    const mark = options.isColored === true ? `${statusMark('error', createPaint(true))} ` : ''
    return { stdout: '', stderr: `${mark}${message}\n${detail}`, exitCode }
  }

  const body = {
    ok: false,
    error: {
      code: known?.code ?? 'INTERNAL',
      kind: known?.kind ?? 'internal',
      message,
      ...(detail !== '' && { detail }),
    },
  }
  return { stdout: `${JSON.stringify(body, undefined, 2)}\n`, stderr: '', exitCode }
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
