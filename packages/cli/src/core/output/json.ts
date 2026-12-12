/** `--json`：整个运行一份 JSON。每一项带上状态和耗时，出错的那项带 error，其他项照常输出 */

import type { Outcome } from '../run/outcome.ts'

export function formatJson(outcomes: Outcome[]): string {
  const items = outcomes.map((outcome) => {
    const { name, plugin, status, durationMs } = outcome
    const base = { name, plugin, status, durationMs: Math.round(durationMs) }
    if (outcome.status !== 'error') return { ...base, ...outcome.result }
    const { code, kind, message } = outcome.error
    return { ...base, ok: false, error: { code, kind, message } }
  })
  const isOk = outcomes.every((outcome) => outcome.status === 'ok')
  return `${JSON.stringify({ ok: isOk, items }, undefined, 2)}\n`
}
