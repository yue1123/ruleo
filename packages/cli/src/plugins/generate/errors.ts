/**
 * generate 的报错：都是 UsageError（使用者能修），code 带 `GENERATE_` 前缀，`--json` 和测试按它区分。
 * 第一句是改法；模板仓库的问题以「在模板仓库里」开头，其余是调用方（命令行、ruleo.config.ts）的问题。
 */

import { UsageError } from '../../index.ts'

export type GenerateErrorCode =
  // 调用方：来源
  | 'NO_SOURCE'
  | 'FETCH_FAILED'
  // 调用方：ruleo.config.ts 的 generate.names 和模板仓库对不上
  | 'CONFIG_INVALID'
  // 模板仓库：generators.json、模板文件
  | 'MANIFEST_INVALID'
  | 'TEMPLATE_INVALID'
  // 调用方：命令行
  | 'UNKNOWN_GENERATOR'
  | 'MISSING_NAME'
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
  // 写文件、输出补丁
  | 'WRITE_FAILED'
  | 'PATCH_BINARY'

export function generateError(
  code: GenerateErrorCode,
  message: string,
  cause?: unknown,
): UsageError {
  return new UsageError(message, { code: `GENERATE_${code}`, cause })
}
