/** 文字在终端里占几列：help、info、generate、run 的对齐和截断都按它算 */

import { it, expect } from 'vitest'

import { displayWidth } from '../src/index.ts'

it.each([
  ['', 0],
  ['build:app', 9],
  ['中文', 4],
  ['（全角）', 8],
  ['한국어', 6],
  ['𠮷', 2],
  // 歧义宽度的符号按一列算：省略号、箭头、框线在常见的终端里都是一列
  ['…→│●', 4],
  ['🚀 发布', 7],
  // 由几个码点拼成的 emoji 合起来占两列
  ['👨‍👩‍👧', 2],
  ['👍🏽', 2],
  ['🇨🇳', 2],
  // 默认按文字画的符号，后面带 U+FE0F 才画成 emoji
  ['⚠', 1],
  ['⚠️', 2],
])('「%s」占 %i 列', (text, width) => {
  expect(displayWidth(text)).toBe(width)
})
