/**
 * `--patch`：stdout 只有各项给出的 git diff，可以直接交给 `git apply`；出错的项写到 stderr。
 * 一份补丁都没有时在 stderr 说一声：两边都是空的话，看不出是没有要改的，还是这个命令不支持 `--patch`
 */

import type { Outcome } from '../run/outcome.ts'
import type { RuleoLinks } from '../../api/context.ts'

import { createPaint } from '../status.ts'
import { debugDetail, errorExtras } from './error.ts'

export function formatPatch(
  outcomes: Outcome[],
  isDebug: boolean,
  links: RuleoLinks,
): { stdout: string; stderr: string } {
  let stdout = ''
  let stderr = ''
  for (const outcome of outcomes) {
    if (outcome.status === 'error') {
      const footer = errorExtras(outcome.error, links).lines(createPaint(false))
      stderr += `${outcome.error.message}\n${isDebug ? debugDetail(outcome.error) : ''}`
      stderr += footer.map((line) => `${line}\n`).join('')
    } else stdout += outcome.result.patch ?? ''
  }
  if (stdout === '' && stderr === '' && outcomes.length > 0) {
    const names = outcomes.map((outcome) => outcome.name).join('、')
    stderr = `${names} 这次没有给出补丁：没有能直接应用的改法，或者不支持 --patch（不是每个命令都支持）。\n`
  }
  return { stdout, stderr }
}
