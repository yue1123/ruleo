/**
 * 测试结束后，按文件、按定义顺序逐个打印用例：是否通过、用例数据、对临时仓库做了什么（写入、暂存、提交、运行脚本）
 * 和得到了什么（退出码、hook 的输出），失败的再附上失败原因。记录由 test/helpers.ts 的 it 写进 task.meta.record。
 *
 * 用例并发执行，边跑边打印会交错，所以等全部结束再打印（排在 default reporter 之前，汇总仍在最后）。
 * 环境变量 CASE_LOG 控制打印哪些用例：all（默认）、failed、off；在 turbo 里运行（如 pnpm verify）时默认只打印失败的
 */
import type { Reporter, TestCase, TestModule } from 'vitest/node'

import path from 'node:path'
import { styleText, stripVTControlCharacters } from 'node:util'

const MODES = ['all', 'failed', 'off'] as const
type Mode = (typeof MODES)[number]

function mode(): Mode {
  const value = MODES.find((item) => item === process.env.CASE_LOG)
  if (value) return value
  // turbo 给每个任务设置 TURBO_HASH
  return process.env.TURBO_HASH ? 'failed' : 'all'
}

const DETAIL = ' '.repeat(6)

function indent(text: string, prefix: string): string {
  return text
    .split('\n')
    .map((line) => `${prefix}${line}`.trimEnd())
    .join('\n')
}

/** 失败原因：断言的说明，有 diff 时附上 diff */
function failure(testCase: TestCase): string {
  const result = testCase.result()
  if (result.state !== 'failed') return ''
  const errors = result.errors.map((error) =>
    [error.message, error.diff].filter(Boolean).join('\n'),
  )
  return stripVTControlCharacters(errors.join('\n\n'))
}

function formatCase(testCase: TestCase): string {
  const state = testCase.result().state
  const mark =
    state === 'passed' ? styleText('green', '✓') : state === 'failed' ? styleText('red', '✗') : '-'
  // it.each 的标题里可能有换行（如提交信息），换成 \n 保持一行
  const title = testCase.fullName.replaceAll('\n', String.raw`\n`)
  const lines = [`  ${mark} ${state === 'failed' ? styleText('red', title) : title}`]
  const record = testCase.meta().record
  if (record) lines.push(styleText('dim', indent(record, DETAIL)))
  const reason = failure(testCase)
  if (reason) {
    lines.push(
      styleText('red', `${DETAIL}失败原因：`),
      styleText('red', indent(reason, `${DETAIL}  │ `)),
    )
  }
  return lines.join('\n')
}

export class CaseReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>): void {
    const shown = mode()
    if (shown === 'off') return
    const isShown = (testCase: TestCase): boolean =>
      shown === 'all' || testCase.result().state === 'failed'
    const output: string[] = []
    for (const testModule of testModules) {
      const cases = [...testModule.children.allTests()].filter((testCase) => isShown(testCase))
      if (cases.length === 0) continue
      const file = path.relative(process.cwd(), testModule.moduleId)
      output.push('', styleText('bold', file))
      for (const testCase of cases) output.push(formatCase(testCase))
    }
    if (output.length > 0) process.stdout.write(`${output.join('\n')}\n`)
  }
}
