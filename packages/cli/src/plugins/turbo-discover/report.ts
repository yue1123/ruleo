/**
 * 把发现结果排成给人看的文字报告。
 */

import type { Fix, Verdict, Category, ScriptReport, DiscoverResult } from './types.ts'

import { ruleoCommand } from '../../index.ts'
import { SETTINGS_KEY, OVERRIDE_HELP } from './settings.ts'

const CATEGORY_LABELS: Record<Category, string> = {
  build: '构建（产出文件）',
  check: '检查（不产出文件）',
  persistent: '常驻',
  'side-effect': '有副作用',
  skip: '不归 turbo 管',
  unknown: '看不出来',
}

const SECTIONS: { title: string; verdict: Verdict }[] = [
  { title: '配置可疑：已经在 turbo 里声明，但配置和脚本实际做的事对不上', verdict: 'suspicious' },
  { title: '建议加入 turbo：值得缓存，但还没声明', verdict: 'suggest' },
  { title: '需要人判断：看不出该怎么配', verdict: 'unknown' },
]

export interface ReportOptions {
  /** 列出每个脚本的判断依据 */
  verbose?: boolean
}

export function formatReport(result: DiscoverResult, options: ReportOptions = {}): string {
  const lines: string[] = []
  const count = (verdict: Verdict) =>
    result.scripts.filter((script) => script.verdict === verdict).length
  // 第一行是一句完整的结论：编辑器、Git 弹窗往往只显示第一行
  lines.push(headline(result, count))

  for (const { title, verdict } of SECTIONS) {
    const reports = result.scripts.filter((script) => script.verdict === verdict)
    if (reports.length === 0) continue
    lines.push('', `${title}（${reports.length}）`)
    for (const report of reports) lines.push(...describeScript(report))
    const fixes = result.fixes.filter((fix) => fix.for === verdict)
    if (fixes.length === 0) {
      continue
    }

    lines.push('', '  改法：')
    for (const fix of fixes) lines.push(...describeFix(fix))
  }

  if (result.fixes.some((fix) => fix.kind === 'turbo-json')) {
    lines.push(
      '',
      `上面对 turbo.json 的改法可以直接拿到补丁：${ruleoCommand()} turbo-discover --patch > turbo.patch，再 git apply turbo.patch。`,
    )
  }

  const rest = count('ok') + count('skip')
  lines.push('')
  if (options.verbose) {
    lines.push(`其余 ${rest} 个脚本不需要改动：`)
    for (const report of result.scripts) {
      if (report.verdict === 'ok' || report.verdict === 'skip')
        lines.push(...describeScript(report))
    }
  } else if (rest > 0) {
    lines.push(`其余 ${rest} 个脚本不需要改动（加 --verbose 查看每个脚本的判断依据）。`)
  }
  return lines.join('\n')
}

/** 没有配置可疑的不等于没有要做的事：还有建议加入、需要人判断的脚本时，第一行要说出来 */
function headline(result: DiscoverResult, count: (verdict: Verdict) => number): string {
  const suspicious = count('suspicious')
  if (suspicious > 0) {
    return `turbo 配置里有 ${suspicious} 个脚本的配置和它实际做的事对不上，按下面「配置可疑」的改法修改。`
  }
  const scanned = `扫描了 ${result.packageCount} 个包的 ${result.scripts.length} 个脚本`
  const pending = [
    ...(count('suggest') > 0 ? [`${count('suggest')} 个脚本建议加入 turbo`] : []),
    ...(count('unknown') > 0 ? [`${count('unknown')} 个脚本需要人判断`] : []),
  ]
  return pending.length === 0
    ? `${scanned}，turbo 配置没有发现问题。`
    : `${scanned}，没有配置可疑的；另有 ${pending.join('、')}，见下文。`
}

function describeScript(report: ScriptReport): string[] {
  const lines = [
    `  ${report.package}#${report.script}  ${CATEGORY_LABELS[report.classification.category]}`,
  ]
  if (report.problem) lines.push(`    问题：${report.problem}`)
  for (const reason of report.classification.reasons) lines.push(`    依据：${reason}`)
  return lines
}

/** 改法里的 JSON 和说明缩进 6 格，排在文件名下面 */
function indent(text: string): string[] {
  return text.split('\n').map((line) => `      ${line}`)
}

function describeFix(fix: Fix): string[] {
  const json = (value: unknown) => indent(JSON.stringify(value, undefined, 2))
  let lines: string[]
  if (fix.kind === 'package-json') {
    lines = [
      `    ${fix.file}：判断后写上这些脚本属于哪一类`,
      ...json({ [SETTINGS_KEY]: { scripts: fix.entries } }),
      ...indent(OVERRIDE_HELP),
    ]
  } else if (fix.create) {
    lines = [`    新建 ${fix.file}：`, ...json({ extends: ['//'], tasks: fix.entries })]
  } else {
    lines = [
      `    ${fix.file} 的 tasks 里加上（已有同名任务时改这几个字段）：`,
      ...json(fix.entries),
    ]
  }
  return [...lines, ...fix.notes.map((note) => `      注意：${note}`)]
}
