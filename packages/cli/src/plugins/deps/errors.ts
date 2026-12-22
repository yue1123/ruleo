/** deps 的报错：都是 UsageError（使用者能修），code 带 `DEPS_` 前缀。第一句是改法 */

import { UsageError } from '../../index.ts'

export type DependencyErrorCode =
  // 命令行
  | 'BLOCKED'
  | 'CONFLICTING_OPTIONS'
  | 'NAMES_REQUIRED'
  | 'NOT_WORKSPACE'
  | 'UNKNOWN_DEPENDENCY'
  | 'VERSION_MISMATCH'
  // pnpm、git
  | 'INSTALL_FAILED'
  | 'PATCH_FAILED'
  | 'QUERY_FAILED'
  // pnpm-workspace.yaml 的写法
  | 'WORKSPACE_FILE_INVALID'

export function dependencyError(
  code: DependencyErrorCode,
  message: string,
  cause?: unknown,
): UsageError {
  return new UsageError(message, { code: `DEPS_${code}`, cause })
}
