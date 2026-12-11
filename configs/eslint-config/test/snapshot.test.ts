/**
 * 第 3 层：规则快照。
 *
 * 记录每类代表性文件最终生效的每条规则：由谁执行、严重级别、选项。
 * 升级插件或修改规则后，快照 diff 会列出具体变化，评审确认后用 `pnpm test -u` 更新。
 */

import { it, expect, describe } from 'vitest'

import { REPRESENTATIVE_FILES, effectiveRulesForFile } from './helpers.ts'

describe('规则快照', () => {
  it.each(Object.entries(REPRESENTATIVE_FILES))('%s（%s）', async (kind, file) => {
    const rules = await effectiveRulesForFile(file)
    // 每条规则一行，diff 时一眼能看出哪条规则变了
    const lines = rules.map(({ rule, tool, severity, options }) => {
      const optionsText = options.length > 0 ? `  ${JSON.stringify(options)}` : ''
      return `${tool.padEnd(6)}  ${severity.padEnd(5)}  ${rule}${optionsText}`
    })
    const count = (tool: string) => rules.filter((r) => r.tool === tool).length
    const header = `# ${file}：oxlint ${count('oxlint')} 条，ESLint ${count('eslint')} 条`
    await expect([header, ...lines, ''].join('\n')).toMatchFileSnapshot(
      `__snapshots__/rules.${kind}.txt`,
    )
  })
})
