/**
 * 单项 `check.turbo`：和 `pnpm ruleo turbo-discover --check` 的判断一致，只有「配置可疑」算发现问题，
 * 建议加入、需要人判断都不算。不是 Turborepo 仓库时跳过。
 */

import type { Result } from '../../index.ts'

import { discover } from './discover.ts'
import { defineRun } from '../../index.ts'
import { formatReport } from './report.ts'
import { findTurboRoot } from './turbo.ts'

/** 这些文件决定发现程序的结论：脚本、turbo 的配置、tsc 输出到哪里 */
const RELEVANT = /(?:^|\/)(?:package\.json|turbo\.jsonc?|tsconfig[^/]*\.json)$/u

/**
 * 组命令 check 的参数里这个单项用到的。check 在另一个插件里，不能引用它的声明，
 * 所以把用到的那一个按原样写成类型。
 */
interface CheckArguments {
  options: { changed: { type: 'boolean'; description: string } }
}

export const run = defineRun<CheckArguments>(async ({ args, cwd, signal, workspace }) => {
  if (findTurboRoot(cwd) === undefined) {
    return skipped('没有 turbo.json')
  }
  if (args.changed === true) {
    const { files } = await workspace.affected()
    if (files.every((file) => !RELEVANT.test(file))) {
      return skipped('这次改动没有碰 package.json、turbo.json 和 tsconfig')
    }
  }

  const result = await discover({ cwd, signal })
  const suspicious = result.scripts.filter((script) => script.verdict === 'suspicious')
  if (suspicious.length === 0) return { ok: true, data: result }
  return {
    ok: false,
    issues: suspicious.map((script) => ({
      message: `按下面「配置可疑」的改法修改 turbo 配置（pnpm ruleo turbo-discover --patch 输出补丁）：${script.package}#${script.script} ${script.problem ?? ''}`,
      rule: 'turbo-discover',
    })),
    data: result,
    text: formatReport(result),
  }
})

function skipped(reason: string): Result {
  return { ok: true, text: `  跳过：${reason}`, data: { skipped: reason } }
}
