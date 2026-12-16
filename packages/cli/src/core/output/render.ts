/** 把执行结果变成要输出的内容。只返回字符串，不碰进程：写到哪里由调用方决定 */

import type { Outcome } from '../run/outcome.ts'
import type { GlobalFlags } from '../reserved.ts'
import type { RegisteredCommand } from '../registry/create.ts'

import { formatJson } from './json.ts'
import { formatText } from './text.ts'
import { formatPatch } from './patch.ts'
import { exitCodeOf } from './exit-code.ts'

export interface Rendered {
  stdout: string
  stderr: string
  exitCode: number
}

/**
 * `isColored` 只影响文字输出：`--json` 和 `--patch` 是给程序读的，从不上色。
 * `isDebug`：几条一起执行时，出错的那一条也带上原因和堆栈
 */
export function renderOutcomes(
  command: RegisteredCommand,
  outcomes: Outcome[],
  flags: GlobalFlags,
  { isColored = false, isDebug = false }: { isColored?: boolean; isDebug?: boolean } = {},
): Rendered {
  const exitCode = exitCodeOf(outcomes)
  if (flags.patch) return { ...formatPatch(outcomes, isDebug), exitCode }
  const stdout = flags.json
    ? formatJson(outcomes, isDebug)
    : formatText(command, outcomes, { isColored, isDebug })
  return { stdout, stderr: '', exitCode }
}
