/** `pnpm ruleo turbo-discover`：输出报告；`--json` 时是完整的发现结果，`--patch` 时是确定的改法 */

import type { discoverArguments } from './index.ts'

import { discover } from './discover.ts'
import { defineRun } from '../../index.ts'
import { formatReport } from './report.ts'

export const run = defineRun<typeof discoverArguments>(async (context) => {
  const { args, cwd, mode, signal, progress } = context
  const result = await progress('向 turbo 查询脚本和生效的配置', () => discover({ cwd, signal }))
  const isSuspicious = result.scripts.some((script) => script.verdict === 'suspicious')
  let patch = ''
  if (mode.patch) {
    // 要用 git，只在 --patch 时加载
    const { createPatch } = await import('./patch.ts')
    patch = await createPatch(result, signal)
  }
  return {
    // 不带 --check 时只是报告：建议加入、需要人判断都不算失败，配置可疑也只在 --check 时算
    ok: !(isSuspicious && args.check === true),
    data: result,
    text: formatReport(result, { verbose: args.verbose === true }),
    ...(patch !== '' && { patch }),
  }
})
