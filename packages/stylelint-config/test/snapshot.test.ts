/**
 * 每类文件实际生效的规则和选项。改规则、升级 stylelint 或官方预设后快照变化是预期的：
 * 先看 diff 确认变化合理，再 `pnpm --filter @ruleo/stylelint-config test -u` 更新。
 */

import { it, expect } from 'vitest'

import { resolvedRules, REPRESENTATIVE_FILES } from './helpers.ts'

it.each(Object.entries(REPRESENTATIVE_FILES))('%s', async (kind, file) => {
  const rules = await resolvedRules(file)
  const lines = Object.entries(rules)
    .filter(([, setting]) => setting !== null)
    .map(([rule, setting]) => {
      const [, ...options] = Array.isArray(setting) ? setting : [setting]
      // 属性顺序的列表很长，只记录分组数
      const shown =
        rule === 'order/properties-order'
          ? `${(setting as unknown[][])[0]?.length ?? 0} 组`
          : options.length > 0
            ? JSON.stringify(options)
            : ''
      return `${rule} ${shown}`.trim()
    })
    .toSorted((a, b) => a.localeCompare(b))
  await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(`__snapshots__/rules.${kind}.txt`)
})
