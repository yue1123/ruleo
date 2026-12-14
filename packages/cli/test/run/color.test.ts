/** 每个包一种颜色：只看包名，同一个包每次都是同一种颜色，列表里挨着的包分得开 */

import { it, expect } from 'vitest'

import { ENTRIES } from './workspace-scripts.ts'
import { packageColor } from '../../src/plugins/run/color.ts'

const NAMES = [...new Set(ENTRIES.map((entry) => entry.package.name))]

it('只看包名：顺序变了、别的包增删了，颜色都不变', () => {
  const before = NAMES.map((name) => packageColor(name))
  const after = NAMES.toReversed()
    .slice(1)
    .map((name) => packageColor(name))
  expect(after).toEqual(before.toReversed().slice(1))
})

it('本仓库 13 个包用到 9 种颜色，相邻的包颜色都不同', () => {
  const colors = NAMES.map((name) => packageColor(name))
  expect(NAMES).toHaveLength(13)
  expect(new Set(colors).size).toBe(9)
  expect(colors.filter((color, index) => color === colors[index - 1])).toEqual([])
})
