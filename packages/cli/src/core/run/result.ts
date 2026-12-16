/** 检查 `run` 的返回值：形状不对时报到插件头上，不让输出阶段撞上一个 undefined */

import type { Result } from '../../api/command.ts'
import type { Runnable } from '../registry/create.ts'

import { cliError, errorMessage } from '../errors.ts'

interface Expected {
  canSetExitCode: boolean
  /** `--json`：`data` 要能转成 JSON。在这里查，错才算在这一条头上；等到输出时才发现，别的结果会跟着丢 */
  isJson: boolean
}

export function checkResult(
  { name, plugin }: Runnable,
  result: unknown,
  expected: Expected,
): Result {
  const problem = findProblem(result, expected)
  if (problem === undefined) return result as Result
  throw cliError(
    'PLUGIN_INVALID_RESULT',
    `插件「${plugin}」的 ${name} 返回值不对，${problem}：run 要返回 { ok, issues?, data?, text?, patch?, exitCode? }。`,
  )
}

function findProblem(result: unknown, { canSetExitCode, isJson }: Expected): string | undefined {
  if (!isRecord(result)) return '返回的不是对象'
  if (typeof result.ok !== 'boolean') return 'ok 要是 true 或 false'
  for (const field of ['text', 'patch']) {
    if (result[field] !== undefined && typeof result[field] !== 'string')
      return `${field} 要是字符串`
  }
  const exitCodeProblem = findExitCodeProblem(result.exitCode, canSetExitCode)
  if (exitCodeProblem !== undefined) return exitCodeProblem
  const dataProblem = isJson ? findDataProblem(result.data) : undefined
  if (dataProblem !== undefined) return dataProblem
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

function findDataProblem(data: unknown): string | undefined {
  try {
    JSON.stringify(data)
    return undefined
  } catch (error) {
    // 循环引用的报错有好几行（画出引用的路径），只取第一行：报错的第一行要是一句完整的话
    const [reason = ''] = errorMessage(error).split('\n', 1)
    return `data 不能转成 JSON（${reason}）`
  }
}

function findExitCodeProblem(exitCode: unknown, canSetExitCode: boolean): string | undefined {
  if (exitCode === undefined) return undefined
  if (!canSetExitCode) {
    return 'exitCode 只有一次只执行一条的命令和子命令能设，和别的几条一起跑的不能'
  }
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
