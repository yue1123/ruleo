/** `--debug` 的输出：每一步做了什么、从进到内核算起过了多久。写到 stderr，不影响 stdout 里的结果 */

export interface Trace {
  enabled: boolean
  /** 记一行，形如 `[ruleo    12.3ms] 说明` */
  step: (message: string) => void
}

export function createTrace(isEnabled: boolean, write: (text: string) => void): Trace {
  const start = performance.now()
  return {
    enabled: isEnabled,
    step(message) {
      if (!isEnabled) return
      const elapsed = (performance.now() - start).toFixed(1).padStart(7)
      write(`[ruleo ${elapsed}ms] ${message}\n`)
    },
  }
}

/** 一段耗时，如 `3.2ms` */
export function formatDuration(milliseconds: number): string {
  return `${milliseconds.toFixed(1)}ms`
}
