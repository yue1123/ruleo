/**
 * create 的报错：都是 UsageError（使用者能修），code 带 `CREATE_` 前缀，`--json` 和测试按它区分。
 * 第一句是改法，只写参数不写命令名：`pnpm create @ruleo` 和 `pnpm ruleo create` 看到的是同一句。
 * @ruleo/templates 的报错（TemplateError）按出错的步骤归类，原文不改；拉取时连不上的，前面加一行改法（unreachableLead）。
 */

import { TemplateError } from '@ruleo/templates'

import { UsageError, unreachableHint } from '../../index.ts'

/** 每个 code 都要列在 docs/reference/create.md 的报错表里，test/create/errors.test.ts 两边对照 */
export const CREATE_ERROR_CODES = [
  // 命令行
  'EMPTY_OPTION',
  'PATCH_UNSUPPORTED',
  'DIRECTORY_REQUIRED',
  'TEMPLATE_REQUIRED',
  'UNKNOWN_TEMPLATE',
  // 目标目录：名字不能做包名、已存在且不是空目录
  'INVALID_NAME',
  'TARGET_UNAVAILABLE',
  // 本机没装 git：拉取、读工作区、git init 都要用
  'GIT_MISSING',
  // 模板仓库：项目没记下地址（upgrade-template）、拉不下来、templates.json 写错了
  'NO_SOURCE',
  'FETCH_FAILED',
  'MANIFEST_INVALID',
  // 组合和写入：模板的层之间冲突、写不进去、没有 git
  'WRITE_FAILED',
  // upgrade-template：没记下来源、没记提交、工作区不干净、上次的冲突没处理完、合并或写入失败
  'NO_PROVENANCE',
  'NO_BASE',
  'DIRTY',
  'UNRESOLVED',
  'UPGRADE_FAILED',
] as const

export type CreateErrorCode = (typeof CREATE_ERROR_CODES)[number]

export function createError(code: CreateErrorCode, message: string, cause?: unknown): UsageError {
  return new UsageError(message, { code: `CREATE_${code}`, cause })
}

/** TemplateError 换成带 `code` 的报错，`lead` 接在原文前面；其余的原样抛出 */
export function rethrowAs(code: CreateErrorCode, error: unknown, lead = ''): never {
  if (error instanceof TemplateError) throw createError(code, `${lead}${error.message}`, error)
  throw error
}

/** 拉取模板仓库是因为连不上而失败时，接在原文前面的一行改法（查地址、--ref 没有用）；别的失败是空的 */
export function unreachableLead(error: unknown): string {
  if (!(error instanceof TemplateError)) return ''
  const hint = unreachableHint(error.message, { target: '模板仓库' })
  return hint === undefined ? '' : `${hint}\n`
}

/** 执行 `step`，它抛出的 TemplateError 换成带 `code` 的报错 */
export async function asCreateError<Value>(
  code: CreateErrorCode,
  step: () => Promise<Value> | Value,
): Promise<Value> {
  try {
    // await 在 try 里：异步的失败也要在这里换
    return await step()
  } catch (error) {
    rethrowAs(code, error)
  }
}

/**
 * 写了参数、值却是空的：多半是脚本里的变量没有值。空的 ref 是远端的 HEAD、空的目录就是当前目录，都会悄悄弄错
 */
export function rejectEmpty(
  name: 'directory' | 'from' | 'ref' | 'source' | 'template',
  value: string | undefined,
): void {
  if (value?.trim() !== '') return
  const label = name === 'directory' ? '项目目录' : `--${name}`
  throw createError('EMPTY_OPTION', `给 ${label} 写上值，或去掉它：现在是空的。`)
}
