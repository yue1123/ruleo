/** 检查 `run` 的返回值：形状不对时报到插件头上，不让输出阶段撞上一个 undefined */

import type { Result } from '../../api/command.ts'
import type { Runnable } from '../registry/create.ts'

import { cliError } from '../errors.ts'

/** 普通命令，还是组命令里的单项：单项不能设 exitCode（几项一起跑，没法各按各的退出码退出） */
export type Role = 'command' | 'item'

export function checkResult({ name, plugin }: Runnable, result: unknown, role: Role): Result {
  const problem = findProblem(result, role)
  if (problem === undefined) return result as Result
  throw cliError(
    'PLUGIN_INVALID_RESULT',
    `插件「${plugin}」的 ${name} 返回值不对，${problem}：run 要返回 { ok, issues?, data?, text?, patch?, exitCode? }。`,
  )
}

function findProblem(result: unknown, role: Role): string | undefined {
  if (!isRecord(result)) return '返回的不是对象'
  if (typeof result.ok !== 'boolean') return 'ok 要是 true 或 false'
  for (const field of ['text', 'patch']) {
    if (result[field] !== undefined && typeof result[field] !== 'string')
      return `${field} 要是字符串`
  }
  const exitCodeProblem = findExitCodeProblem(result.exitCode, role)
  if (exitCodeProblem !== undefined) return exitCodeProblem
  if (result.issues === undefined) return undefined
  if (!Array.isArray(result.issues)) return 'issues 要是数组'
  for (const [index, issue] of (result.issues as unknown[]).entries()) {
    const at = `issues[${String(index)}]`
    if (!isRecord(issue) || typeof issue.message !== 'string') return `${at}.message 要是字符串`
    if (issue.file !== undefined && typeof issue.file !== 'string') return `${at}.file 要是字符串`
    if (issue.line !== undefined && typeof issue.line !== 'number') return `${at}.line 要是数字`
    if (issue.rule !== undefined && typeof issue.rule !== 'string') return `${at}.rule 要是字符串`
  }
  return undefined
}

function findExitCodeProblem(exitCode: unknown, role: Role): string | undefined {
  if (exitCode === undefined) return undefined
  if (role === 'item') return 'exitCode 只有普通命令能设，组命令的单项不能'
  const isValid =
    typeof exitCode === 'number' &&
    Number.isSafeInteger(exitCode) &&
    exitCode >= 0 &&
    exitCode <= 255
  return isValid ? undefined : 'exitCode 要是 0–255 的整数'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
