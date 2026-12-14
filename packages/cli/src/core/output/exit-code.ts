import type { Outcome } from '../run/outcome.ts'

/** 退出码：0 通过、1 发现问题、2 命令本身出错 */
export const EXIT_CODE = { ok: 0, issues: 1, error: 2 } as const

/**
 * 有一项出错就是 2；命令给了 exitCode（把终端交给了子进程）就用它；否则有一项发现问题就是 1。
 * exitCode 只有普通命令能设（run/result.ts 检查），这时结果只有这一项
 */
export function exitCodeOf(outcomes: Outcome[]): number {
  if (outcomes.some((outcome) => outcome.status === 'error')) return EXIT_CODE.error
  const [given] = outcomes.flatMap((outcome) =>
    outcome.status === 'error' || outcome.result.exitCode === undefined
      ? []
      : [outcome.result.exitCode],
  )
  if (given !== undefined) return given
  if (outcomes.some((outcome) => outcome.status === 'issues')) return EXIT_CODE.issues
  return EXIT_CODE.ok
}
