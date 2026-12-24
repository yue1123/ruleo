/**
 * 每类文件实际生效的规则和选项。改规则、升级 stylelint 或官方预设后快照变化是预期的：
 * 先看 diff 确认变化合理，再 `pnpm --filter @ruleo/stylelint-config test -u` 更新。
 */

import path from 'node:path'
import { it, expect } from 'vitest'

import { defineConfig } from '../src/index.ts'
import { ownConfigs, resolvedRules, REPRESENTATIVE_FILES } from './helpers.ts'

it.each(Object.entries(REPRESENTATIVE_FILES))('%s', async (kind, file) => {
  const rules = await resolvedRules(file)
  const lines = Object.entries(rules)
    .filter(([, setting]) => setting !== null)
    .map(([rule, setting]) => {
      const [, ...options] = Array.isArray(setting) ? setting : [setting]
      // 属性顺序的列表很长，只记录分组数
      if (rule === 'order/properties-order') {
        return `${rule} ${(setting as unknown[][])[0]?.length ?? 0} 组`
      }
      return options.length > 0 ? `${rule} ${JSON.stringify(options)}` : rule
    })
    .toSorted((a, b) => a.localeCompare(b))
  await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(`__snapshots__/rules.${kind}.txt`)
})

it('本包按文件类型区分的设置（overrides 的 files）都有代表文件', () => {
  const representatives = Object.values(REPRESENTATIVE_FILES)
  const uncovered = ownConfigs(defineConfig())
    .flatMap((config) => config.overrides ?? [])
    .map((override) => [override.files].flat())
    .filter((globs) =>
      globs.every((glob) => representatives.every((file) => !path.matchesGlob(file, glob))),
    )
  expect(
    uncovered,
    '这些 files 没有代表文件，规则快照覆盖不到：在 test/helpers.ts 的 REPRESENTATIVE_FILES 里各加一个',
  ).toEqual([])
})
