/**
 * 第 3 层：规则快照。
 *
 * 记录每类代表性文件最终生效的每条规则：由谁执行、严重级别、选项。
 * 升级插件或修改规则后，快照 diff 会列出具体变化，评审确认后用 `pnpm test -u` 更新。
 */
import { describe, expect, it } from 'vitest'
import {
  eslintRulesForFile,
  matchSourceRule,
  normalizeEntry,
  oxlintRulesForFile,
  REPRESENTATIVE_FILES,
} from './helpers.ts'

describe('规则快照', () => {
  it.each(Object.entries(REPRESENTATIVE_FILES))('%s（%s）', async (kind, file) => {
    const full = await eslintRulesForFile(file, false)
    const eslint = await eslintRulesForFile(file, true)
    const oxlint = oxlintRulesForFile(file)
    const rows = [
      // oxlint 规则用它在源配置中的 ESLint 名字展示，方便和 ESLint 规则放在一起比较
      ...oxlint.map(
        (rule) => [matchSourceRule(rule, full) ?? rule.name, 'oxlint', rule.entry] as const,
      ),
      ...Object.entries(eslint).map(([rule, entry]) => [rule, 'eslint', entry] as const),
    ].toSorted(([a], [b]) => a.localeCompare(b))

    // 每条规则一行，diff 时一眼能看出哪条规则变了
    const lines = rows.map(([rule, tool, entry]) => {
      const { severity, options } = normalizeEntry(entry)
      const opts = options.length > 0 ? `  ${JSON.stringify(options)}` : ''
      return `${tool.padEnd(6)}  ${severity.padEnd(5)}  ${rule}${opts}`
    })
    const header = `# ${file}：oxlint ${oxlint.length} 条，ESLint ${Object.keys(eslint).length} 条`
    await expect([header, ...lines, ''].join('\n')).toMatchFileSnapshot(
      `__snapshots__/rules.${kind}.txt`,
    )
  })
})
