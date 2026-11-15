/**
 * 待确认的旧版差异：`src/configs/legacy-differences.ts` 列出的差异，必须与旧版规则（legacy-config.ts）
 * 和现在的基础规则逐类文件对比出来的差异完全一致，不多也不少。
 *
 * 失败时：
 * - 「多出」的规则：升级官方预设或改了 base.ts 后出现了新差异，在 legacy-differences.ts 里补一条
 * - 「缺少」的规则：差异已经不存在（改回了旧版行为或官方跟进了），从 legacy-differences.ts 里删掉
 */

import { it, expect, describe } from 'vitest'

import type { FileKind } from './helpers.ts'

import { legacyConfig } from './legacy-config.ts'
import { baseConfig } from '../src/configs/base.ts'
import { resolvedRules, REPRESENTATIVE_FILES } from './helpers.ts'
import { LEGACY_DIFFERENCES } from '../src/configs/legacy-differences.ts'

/** 关闭（null）和没设置都算关闭；`true` 与 `[true]` 相同 */
function normalize(setting: unknown): string {
  if (setting === undefined || setting === null) return 'off'
  return JSON.stringify(Array.isArray(setting) ? setting : [setting])
}

async function actualDifferences(file: string): Promise<string[]> {
  const legacy = await resolvedRules(file, legacyConfig)
  const current = await resolvedRules(file, baseConfig)
  return [...new Set([...Object.keys(legacy), ...Object.keys(current)])]
    .filter((rule) => normalize(legacy[rule]) !== normalize(current[rule]))
    .toSorted((a, b) => a.localeCompare(b))
}

describe('与旧版的差异都已列出', () => {
  it.each(Object.entries(REPRESENTATIVE_FILES))('%s', async (kind, file) => {
    const listed = LEGACY_DIFFERENCES.filter((difference) =>
      difference.files.includes(kind as FileKind),
    )
      .flatMap((difference) => difference.rules)
      .toSorted((a, b) => a.localeCompare(b))
    expect(listed).toEqual(await actualDifferences(file))
  })

  it('同一条规则在同一类文件上只列一次', () => {
    for (const kind of Object.keys(REPRESENTATIVE_FILES)) {
      const rules = LEGACY_DIFFERENCES.filter((difference) =>
        difference.files.includes(kind as FileKind),
      ).flatMap((difference) => difference.rules)
      expect(rules).toEqual([...new Set(rules)])
    }
  })
})
