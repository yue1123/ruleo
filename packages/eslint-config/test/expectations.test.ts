import type { Diagnostic } from './helpers.ts'
/**
 * 第 1 层：样例测试。
 *
 * 对 fixtures/ 下的每个文件真实运行 oxlint + 分工后的 ESLint，断言：
 * - 每个 `// expect: 规则名`（模板中用 `<!-- expect: 规则名 -->`）标记（作用于下一行）恰好被报告一次：没人报 = 规则静默失效，报两次 = 两个工具重复执行
 * - 没有标记之外的报错（没有标记的文件应当零报错）
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { byText, FIXTURES_DIR, runEslint, runOxlint } from './helpers.ts'

// 支持 `// expect: 规则` 和模板里的 `<!-- expect: 规则 -->`
const EXPECT_MARKER = /(?:\/\/|<!--)\s*expect:\s*(?<rules>.+?)\s*(?:-->)?$/

function parseExpectations(file: string): string[] {
  const lines = readFileSync(path.join(FIXTURES_DIR, file), 'utf8').split('\n')
  return lines.flatMap((text, index) => {
    const rules = EXPECT_MARKER.exec(text)?.groups?.rules
    if (!rules) return []
    // 标记作用于下一行（行号从 1 开始，所以下一行是 index + 2）
    return rules.split(',').map((rule) => `L${index + 2} ${rule.trim()}`)
  })
}

const format = (d: Diagnostic) => `L${d.line} ${d.rule}`
const fixtures = readdirSync(FIXTURES_DIR, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(?:[cm]?[jt]sx?|vue)$/.test(file))
  .toSorted(byText)

describe('lint 规则样例', () => {
  it('找到了样例文件', () => {
    expect(fixtures.length).toBeGreaterThan(0)
  })

  it.each(fixtures)('%s', async (file) => {
    const actual = [...runOxlint(file), ...(await runEslint(file))]
    const report = actual.map((d) => `${format(d)}  (${d.tool})`).toSorted(byText)
    expect(
      actual.map((d) => format(d)).toSorted(byText),
      `实际报错：\n  ${report.join('\n  ') || '（无）'}`,
    ).toEqual(parseExpectations(file).toSorted(byText))
  })
})
