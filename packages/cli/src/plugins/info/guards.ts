/** info 里几处都要用的小判断 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** 报错里带上原因时用：抛出来的不一定是 Error */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
