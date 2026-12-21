/**
 * generate 的报错：都是 UsageError（使用者能修），code 带 `GENERATE_` 前缀，`--json` 和测试按它区分。
 * 第一句是改法；模板仓库的问题以「在模板仓库里」开头，其余是调用方（命令行、ruleo.config.ts）的问题。
 */

import { TemplateError } from '@ruleo/templates'

import { UsageError, unreachableHint } from '../../index.ts'

export type GenerateErrorCode =
  // 调用方：来源
  | 'NO_SOURCE'
  | 'FETCH_FAILED'
  // 调用方：项目根目录 package.json 里记下的模板来源（ruleo.template）写坏了
  | 'PROVENANCE_INVALID'
  // 调用方：ruleo.config.ts 的 generate.names 和模板仓库对不上
  | 'CONFIG_INVALID'
  // 模板仓库：generators.json、模板文件
  | 'MANIFEST_INVALID'
  | 'TEMPLATE_INVALID'
  // 调用方：命令行
  | 'EMPTY_OPTION'
  | 'UNKNOWN_GENERATOR'
  | 'INVALID_NAME'
  | 'MALFORMED_SET'
  | 'UNKNOWN_OPTION'
  | 'DUPLICATE_OPTION'
  | 'INVALID_CHOICE'
  | 'MISSING_OPTION'
  | 'INVALID_PATH'
  // 调用方：目标包
  | 'UNKNOWN_PACKAGE'
  | 'NO_PACKAGE'
  | 'PACKAGE_UNUSED'
  | 'NO_FRAMEWORK'
  | 'FRAMEWORK_UNSUPPORTED'
  // 看磁盘上有什么、写文件、输出补丁
  | 'READ_FAILED'
  | 'WRITE_FAILED'
  | 'PATCH_BINARY'

export function generateError(
  code: GenerateErrorCode,
  message: string,
  cause?: unknown,
): UsageError {
  return new UsageError(message, { code: `GENERATE_${code}`, cause })
}

/** TemplateError 换成带 `code` 的报错，`lead` 接在原文前面；其余的原样抛出 */
export function rethrowAs(code: GenerateErrorCode, error: unknown, lead = ''): never {
  if (error instanceof TemplateError) throw generateError(code, `${lead}${error.message}`, error)
  throw error
}

/** 拉取模板仓库是因为连不上而失败时，接在原文前面的一行改法（查地址、--ref 没有用）；别的失败是空的 */
export function unreachableLead(error: unknown): string {
  if (!(error instanceof TemplateError)) return ''
  const hint = unreachableHint(error.message, { target: '模板仓库' })
  return hint === undefined ? '' : `${hint}\n`
}

/**
 * 写了参数、值却是空的：多半是脚本里的变量没有值。当成没写或当成当前目录会悄悄写错地方、拉错版本
 * （空的目录名就是根目录，空的 ref 是远端的 HEAD）
 */
export function rejectEmpty(name: 'package' | 'ref' | 'source', value: string | undefined): void {
  if (value?.trim() !== '') return
  throw generateError('EMPTY_OPTION', `给 --${name} 写上值，或去掉它：现在是空的。`)
}
