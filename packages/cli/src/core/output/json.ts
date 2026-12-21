/** `--json`：整个运行一份 JSON。每一项带上状态和耗时，出错的那项带 error，其他项照常输出 */

import type { Outcome } from '../run/outcome.ts'
import type { RuleoLinks } from '../../api/context.ts'

import { debugDetail, errorExtras } from './error.ts'

/** `isDebug`：出错的那项带上堆栈，字段和整条命令出错时一样叫 `detail` */
export function formatJson(outcomes: Outcome[], isDebug: boolean, links: RuleoLinks): string {
  const items = outcomes.map((outcome) => {
    const { name, plugin, status, durationMs } = outcome
    const base = { name, plugin, status, durationMs: Math.round(durationMs) }
    if (outcome.status !== 'error') {
      // 只取约定的字段：插件多返回的（name、status）会盖掉内核给的
      const { ok, issues, data, text, patch, exitCode } = outcome.result
      return { ...base, ok, issues, data, text, patch, exitCode }
    }
    const { code, kind, message } = outcome.error
    return {
      ...base,
      ok: false,
      error: {
        code,
        kind,
        message,
        ...errorExtras(outcome.error, links).fields,
        ...(isDebug && { detail: debugDetail(outcome.error) }),
      },
    }
  })
  const isOk = outcomes.every((outcome) => outcome.status === 'ok')
  return `${JSON.stringify({ ok: isOk, items }, undefined, 2)}\n`
}
