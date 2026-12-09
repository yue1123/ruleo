/**
 * 自动修复不能改变样式的行为：提交时 Git hooks 会带 --fix 运行并重新暂存，修复结果不经过人看。
 * 只报错、不该自动修复的规则在这里各放一个用例。
 */

import { it, expect } from 'vitest'

import { lint } from './helpers.ts'

it('废弃的选择器只报错，不换成 :is()（:is() 要求的浏览器版本更高）', async () => {
  const code = '.menu:-webkit-any(a, button) {\n  color: red;\n}\n'
  const { output, warnings } = await lint(code, 'src/a.css', { fix: true })
  expect(output).toBe(code)
  expect(warnings).toEqual(['1 selector-no-deprecated'])
})

/**
 * 作用于同一处的两种写法：先写兼容写法（物理属性、旧名、带前缀的写法）再写新写法覆盖它，排序后必须保持这个先后。
 * 后写的生效，顺序反了生效的值就变了
 */
const SAME_TARGET_PAIRS: [string, string][] = [
  ['left: 1px', 'inset-inline-start: 2px'],
  ['top: 1px', 'inset-block: 2px'],
  ['width: 100px', 'inline-size: 50px'],
  ['max-height: 100px', 'max-block-size: 50px'],
  ['padding-top: 1px', 'padding-block: 2px'],
  ['margin-left: 1px', 'margin-inline-start: 2px'],
  ['margin-right: 1px', 'margin-inline: 2px'],
  ['-ms-overflow-x: hidden', 'overflow-x: auto'],
  ['overflow-y: hidden', 'overflow-block: auto'],
  ['overscroll-behavior-x: none', 'overscroll-behavior-inline: auto'],
  ['grid-gap: 1px', 'gap: 2px'],
  ['grid-row-gap: 1px', 'row-gap: 2px'],
  ['word-wrap: break-word', 'overflow-wrap: anywhere'],
  ['border-left: 1px solid', 'border-inline: 2px solid'],
  ['border-top-color: red', 'border-block-start-color: blue'],
  ['border-top-left-radius: 1px', 'border-start-start-radius: 2px'],
]

it.each(SAME_TARGET_PAIRS)('属性顺序的修复保持 %s 在 %s 前面', async (legacy, modern) => {
  // will-change 属于最后一组，放在最前面，修复一定会重排整个块
  const code = `.a {\n  will-change: auto;\n  ${legacy};\n  ${modern};\n}\n`
  const { output } = await lint(code, 'src/a.css', { fix: true })
  expect(output).toBe(`.a {\n  ${legacy};\n  ${modern};\n  will-change: auto;\n}\n`)
})
