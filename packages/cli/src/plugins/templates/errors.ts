/**
 * templates 的报错：都是 UsageError（使用者能修），code 带 `TEMPLATES_` 前缀，第一句是改法。
 * 每个 code 都要列在 docs/cli/reference.md 的报错表里
 */

import { TemplateError } from '@ruleo/templates'

import { UsageError } from '../../index.ts'

export type TemplatesErrorCode =
  // 命令行
  | 'EMPTY_OPTION'
  | 'PATCH_UNSUPPORTED'
  // 目标目录已存在且不是空目录
  | 'TARGET_UNAVAILABLE'
  // 本机没装 git：写完要 git init
  | 'GIT_MISSING'
  | 'WRITE_FAILED'

export function templatesError(
  code: TemplatesErrorCode,
  message: string,
  cause?: unknown,
): UsageError {
  return new UsageError(message, { code: `TEMPLATES_${code}`, cause })
}

/** 执行 `step`，它抛出的 TemplateError 换成带 `code` 的报错，其余的原样抛出 */
export async function asTemplatesError<Value>(
  code: TemplatesErrorCode,
  step: () => Promise<Value> | Value,
): Promise<Value> {
  try {
    // await 在 try 里：异步的失败也要在这里换
    return await step()
  } catch (error) {
    if (error instanceof TemplateError) throw templatesError(code, error.message, error)
    throw error
  }
}
