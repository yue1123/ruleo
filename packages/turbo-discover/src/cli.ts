#!/usr/bin/env node
/**
 * turbo-discover：扫描所有包的脚本，报告哪些值得放进 turbo、哪些配错了。
 *
 *   turbo-discover            输出报告
 *   turbo-discover --check    有「配置可疑」时以 1 退出（放进 verify / CI）
 *   turbo-discover --json     输出 JSON
 *   turbo-discover --verbose  列出每个脚本的判断依据
 */

import { parseArgs } from 'node:util'

import { discover } from './discover.ts'
import { formatReport } from './report.ts'
import { DiscoverError } from './settings.ts'

const HELP = `用法：turbo-discover [--check] [--json] [--verbose]

扫描 Turborepo 仓库里所有包的脚本，按脚本实际做的事给出 turbo 配置建议：
  建议加入   值得缓存但还没写进 turbo.json 的脚本
  配置可疑   写进了 turbo.json，但缓存或 outputs 配错的脚本
  需要人判断 看不出该怎么配的脚本，判断后写进 package.json 的 turboDiscover

  --check    有「配置可疑」时以 1 退出
  --json     输出 JSON
  --verbose  列出每个脚本的判断依据`

/** 命令行参数；写错时转成 DiscoverError，只输出说明 */
function readArguments() {
  try {
    return parseArgs({
      options: {
        check: { type: 'boolean' },
        help: { short: 'h', type: 'boolean' },
        json: { type: 'boolean' },
        verbose: { type: 'boolean' },
      },
    }).values
  } catch (error) {
    throw new DiscoverError((error as Error).message, { cause: error })
  }
}

async function main(): Promise<number> {
  const values = readArguments()
  if (values.help) {
    process.stdout.write(`${HELP}\n`)
    return 0
  }
  const result = await discover()
  const output = values.json
    ? JSON.stringify(result, undefined, 2)
    : formatReport(result, { verbose: values.verbose ?? false })
  process.stdout.write(`${output}\n`)
  const isSuspicious = result.scripts.some((script) => script.verdict === 'suspicious')
  return isSuspicious && values.check ? 1 : 0
}

try {
  process.exitCode = await main()
} catch (error) {
  if (error instanceof DiscoverError) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 2
  } else {
    throw error
  }
}
