/** 每个包一种颜色：按包名算，同一批包里不重复，同一批包每次都是同样的颜色 */

import { it, expect } from 'vitest'

import { ENTRIES } from './workspace-scripts.ts'
import { painter, packageColors } from '../../src/plugins/run/color.ts'

const NAMES = [...new Set(ENTRIES.map((entry) => entry.package.name))]

it('本仓库 13 个包颜色都不同', () => {
  const colors = packageColors(NAMES)
  expect(NAMES).toHaveLength(13)
  expect(new Set(colors.values()).size).toBe(13)
})

it('包的先后不影响颜色', () => {
  expect(packageColors(NAMES.toReversed())).toEqual(packageColors(NAMES))
})

it('不超过 16 个包就不会同色，再多才重复', () => {
  const names = Array.from({ length: 17 }, (_, index) => `@scope/package-${index}`)
  const distinct = (list: string[]) => new Set(packageColors(list).values()).size
  expect(distinct(names.slice(0, 16))).toBe(16)
  expect(distinct(names)).toBe(16)
})

it('去掉一个包，只有被顺延过的包可能变色：本仓库每次最多变两个', () => {
  const all = packageColors(NAMES)
  const changes = NAMES.map((removed) => {
    const rest = packageColors(NAMES.filter((name) => name !== removed))
    return [...rest].filter(([name, color]) => all.get(name) !== color).length
  })
  expect(Math.max(...changes)).toBe(2)
  expect(changes.filter((count) => count === 0).length).toBeGreaterThan(NAMES.length / 2)
})

it('256 色写成 38;5;编号，和别的样式叠在一起', () => {
  const paint = painter(true)
  expect(paint([33], 'cli')).toBe('\u{1B}[38;5;33mcli\u{1B}[39m')
  expect(paint(['bold', 33], 'dev')).toBe('\u{1B}[38;5;33m\u{1B}[1mdev\u{1B}[22m\u{1B}[39m')
  expect(painter(false)([33], 'cli')).toBe('cli')
})
