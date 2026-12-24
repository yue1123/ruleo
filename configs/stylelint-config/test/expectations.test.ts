/**
 * 样例：fixtures/ 下每个文件用本包的配置真实运行 stylelint。
 *
 * `expect: 规则名[, 规则名]` 注释标记它的下一行应当报这些规则，每条恰好一次；没有标记的行不应有报错。
 * 每类文件（.css / .scss / .vue / HTML 类）至少一个样例，确认语法和预设都接对了。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

import { lint, REPRESENTATIVE_FILES } from './helpers.ts'
import { TAILWIND_AT_RULES } from '../src/configs/tailwind.ts'

const FIXTURES = 'test/fixtures'
const FIXTURES_DIRECTORY = path.resolve(import.meta.dirname, '..', FIXTURES)
const MARKER = /expect:\s*([\w/@,\s-]+?)\s*(?:\*\/|-->|$)/

/** 从注释标记解析出期望的报错：`行号 规则名` */
function expectedWarnings(code: string): string[] {
  return code.split('\n').flatMap((line, index) => {
    const match = MARKER.exec(line)
    if (!match?.[1]) return []
    // 标记作用于下一行，行号从 1 开始
    return match[1].split(',').map((rule) => `${index + 2} ${rule.trim()}`)
  })
}

/** `行号 规则名` 里的行号 */
function lineOf(warning: string): number {
  return Number(warning.split(' ', 1)[0])
}

const fixtures = readdirSync(FIXTURES_DIRECTORY)

describe('fixtures', () => {
  it('每类文件都有样例', () => {
    const extensions = new Set(fixtures.map((file) => path.extname(file)))
    for (const file of Object.values(REPRESENTATIVE_FILES)) {
      const extension = path.extname(file)
      expect(extensions).toContain(extension)
    }
  })

  it('Tailwind 放行的每个 @ 规则在 tailwind.css 里都有写法', () => {
    const code = readFileSync(path.join(FIXTURES_DIRECTORY, 'tailwind.css'), 'utf8')
    const missing = TAILWIND_AT_RULES.filter(
      (name) => !new RegExp(String.raw`^\s*@${name}(?![\w-])`, 'm').test(code),
    )
    expect(
      missing,
      '放行列表（src/configs/tailwind.ts）里的这些 @ 规则没有样例：在 test/fixtures/tailwind.css 里各补一个写法，.scss 里也会写的在 tailwind.scss 也补',
    ).toEqual([])
  })

  it.each(fixtures)('%s', async (file) => {
    const code = readFileSync(path.resolve(import.meta.dirname, '..', FIXTURES, file), 'utf8')
    const { warnings } = await lint(code, `${FIXTURES}/${file}`)
    expect(warnings).toEqual(expectedWarnings(code).toSorted((a, b) => lineOf(a) - lineOf(b)))
  })
})
