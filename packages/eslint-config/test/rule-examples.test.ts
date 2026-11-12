/**
 * 规则正反例（文档站数据）的完整性检查。
 * 例子本身是否真的报错 / 零报错，由 expectations.test.ts 负责。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

import { byText, EXPECT_MARKER } from './helpers.ts'
import { EXAMPLES_DIR, RULE_EXAMPLES, findExampleFile, buildRuleExamples } from './rule-examples.ts'

const ids = RULE_EXAMPLES.map((example) => example.id)

describe('规则正反例', () => {
  it('fixtures/examples/ 下的目录与 RULE_EXAMPLES 一一对应', () => {
    const directories = readdirSync(EXAMPLES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    expect(directories.toSorted(byText)).toEqual(ids.toSorted(byText))
  })

  it.each(ids)('%s：有反例和正例，反例带 expect 标记', (id) => {
    const bad = findExampleFile(id, 'bad')
    const good = findExampleFile(id, 'good')
    expect(bad, '缺少 bad 开头的文件').toBeDefined()
    expect(good, '缺少 good 开头的文件').toBeDefined()
    const source = readFileSync(path.join(EXAMPLES_DIR, id, bad!), 'utf8')
    expect(source.split('\n').some((line) => EXPECT_MARKER.test(line))).toBe(true)
  })

  it('生成的数据：反例有报错且标记已去掉，正例零报错', async () => {
    const examples = await buildRuleExamples()
    for (const example of examples) {
      expect(example.bad.diagnostics.length, example.id).toBeGreaterThan(0)
      expect(example.bad.code, example.id).not.toMatch('expect:')
      expect(example.good.diagnostics, example.id).toEqual([])
      for (const d of example.bad.diagnostics) {
        expect(example.bad.code.split('\n')[d.line - 1], `${example.id} ${d.rule}`).toBeDefined()
      }
    }
  })
})
