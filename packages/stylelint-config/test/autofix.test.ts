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
