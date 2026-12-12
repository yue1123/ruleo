import type { Outcome } from '../run/outcome.ts'

/** 退出码：0 通过、1 发现问题、2 命令本身出错 */
export const EXIT_CODE = { ok: 0, issues: 1, error: 2 } as const

/** 有一项出错就是 2，否则有一项发现问题就是 1 */
export function exitCodeOf(outcomes: Outcome[]): number {
  if (outcomes.some((outcome) => outcome.status === 'error')) return EXIT_CODE.error
  if (outcomes.some((outcome) => outcome.status === 'issues')) return EXIT_CODE.issues
  return EXIT_CODE.ok
}
