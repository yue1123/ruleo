/** `--patch`：stdout 只有各项给出的 git diff，可以直接交给 `git apply`；出错的项写到 stderr */

import type { Outcome } from '../run/outcome.ts'

export function formatPatch(outcomes: Outcome[]): { stdout: string; stderr: string } {
  let stdout = ''
  let stderr = ''
  for (const outcome of outcomes) {
    if (outcome.status === 'error') stderr += `${outcome.error.message}\n`
    else stdout += outcome.result.patch ?? ''
  }
  return { stdout, stderr }
}
