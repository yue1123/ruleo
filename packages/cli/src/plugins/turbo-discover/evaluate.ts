/**
 * 把脚本的分类和 turbo 实际生效的配置对照，得出结论（Verdict）和改法（Fix）。
 */

import path from 'node:path'

import type { Fix, Verdict, ScriptReport, DeclaredTask, Classification } from './types.ts'

export type Candidate = Omit<ScriptReport, 'problem' | 'verdict'>

/** 一个类别在 turbo 里该怎么配；`unknown` / `skip` 没有答案 */
function desiredTask(classification: Classification): Record<string, unknown> | undefined {
  switch (classification.category) {
    case 'build': {
      return { outputs: classification.outputs }
    }
    case 'check': {
      return { outputs: [] }
    }
    case 'persistent': {
      return { cache: false, persistent: true }
    }
    case 'side-effect': {
      return { cache: false }
    }
    default: {
      return undefined
    }
  }
}

/** glob 的固定前缀目录：`dist/**` → `dist`，`**` → 空字符串 */
function globBase(glob: string): string {
  const parts = glob.split('/')
  const index = parts.findIndex((part) => /[*?[{]/.test(part))
  return (index === -1 ? parts : parts.slice(0, index)).join('/')
}

/** 已声明的 outputs 是否覆盖了推断出的产出（只认 `目录/**` 这类整目录的写法） */
function isCovered(output: string, declared: string[]): boolean {
  const base = globBase(output)
  return declared.some((glob) => {
    if (glob.startsWith('!') || !/(?:^|\/)\*\*(?:\/\*)?$/.test(glob)) return false
    const declaredBase = globBase(glob)
    return declaredBase === '' || base === declaredBase || base.startsWith(`${declaredBase}/`)
  })
}

function missingOutputs(classification: Classification, declared: DeclaredTask): string[] {
  return classification.outputs.filter(
    (output) => !output.startsWith('!') && !isCovered(output, declared.outputs),
  )
}

/** 已声明但配错时，要改的字段 */
function patchFor(candidate: Candidate): Record<string, unknown> {
  const { classification, declared } = candidate
  if (declared && classification.category === 'build') {
    return { outputs: [...declared.outputs, ...missingOutputs(classification, declared)] }
  }
  return desiredTask(classification) ?? {}
}

export function judge(candidate: Candidate): Pick<ScriptReport, 'problem' | 'verdict'> {
  const { classification, declared } = candidate
  switch (classification.category) {
    case 'skip': {
      return { verdict: 'skip' }
    }
    case 'unknown': {
      // 已经声明过，说明有人判断过了
      return { verdict: declared ? 'ok' : 'unknown' }
    }
    case 'persistent': {
      if (!declared || (!declared.cache && declared.persistent)) return { verdict: 'ok' }
      const wrong: string[] = []
      if (declared.cache) wrong.push('开了缓存')
      if (!declared.persistent) wrong.push('没写 persistent: true')
      return {
        problem: `会一直运行，但${wrong.join('、')}：turbo 会把它当成会结束的任务`,
        verdict: 'suspicious',
      }
    }
    case 'side-effect': {
      if (!declared?.cache) return { verdict: 'ok' }
      return {
        problem: '会改源码或有副作用，但开了缓存：命中缓存时整个任务会被跳过',
        verdict: 'suspicious',
      }
    }
    case 'build': {
      if (!declared) return { verdict: 'suggest' }
      if (!declared.cache) return { verdict: 'ok' }
      const missing = missingOutputs(classification, declared)
      if (missing.length === 0) return { verdict: 'ok' }
      return {
        problem: `会产出 ${missing.join('、')}，但 outputs 里没有：命中缓存时这些文件不会恢复`,
        verdict: 'suspicious',
      }
    }
    case 'check': {
      return { verdict: declared ? 'ok' : 'suggest' }
    }
  }
}

/** 某个目录里 turbo 的配置文件（相对仓库根目录），以及它是否已经存在 */
export type TurboConfigLookup = (directory: string) => { exists: boolean; file: string }

/** 按文件和结论收集改法 */
class Fixes {
  readonly #fixes = new Map<string, Fix>()

  /** 按创建顺序排列 */
  readonly #list: Fix[] = []

  readonly #turboConfigs = new Map<string, ReturnType<TurboConfigLookup>>()

  readonly #lookup: TurboConfigLookup

  constructor(lookup: TurboConfigLookup) {
    this.#lookup = lookup
  }

  #get(kind: Fix['kind'], file: string, isMissing: boolean, verdict: Verdict): Fix {
    const key = `${verdict}\0${file}`
    let fix = this.#fixes.get(key)
    if (!fix) {
      fix = { create: isMissing, entries: {}, file, for: verdict, kind, notes: [] }
      this.#fixes.set(key, fix)
      this.#list.push(fix)
    }
    return fix
  }

  /** 某个目录的 turbo.json（或已有的 turbo.jsonc） */
  turboJson(directory: string, verdict: Verdict): Fix {
    let config = this.#turboConfigs.get(directory)
    if (!config) {
      config = this.#lookup(directory)
      this.#turboConfigs.set(directory, config)
    }
    return this.#get('turbo-json', config.file, !config.exists, verdict)
  }

  /** 某个目录的 package.json */
  packageJson(directory: string, verdict: Verdict): Fix {
    return this.#get('package-json', path.posix.join(directory, 'package.json'), false, verdict)
  }

  list(): Fix[] {
    return this.#list
  }
}

/** 出现次数最多的配置（并列时取先出现的） */
function majority(configs: Record<string, unknown>[]): Record<string, unknown> {
  const counts = new Map<string, { config: Record<string, unknown>; count: number }>()
  for (const config of configs) {
    const key = JSON.stringify(config)
    const entry = counts.get(key) ?? { config, count: 0 }
    entry.count += 1
    counts.set(key, entry)
  }
  let best: { config: Record<string, unknown>; count: number } | undefined
  for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry
  return best!.config
}

/**
 * 生成改法。turbo 的任务配置按任务名对所有包生效，所以：
 * - 新任务：根目录 turbo.json 写多数包需要的配置，其余同名脚本在各自包的 turbo.json 里覆盖
 * - 配错的任务：同名的已声明脚本都错得一样时改根目录，否则在各自包的 turbo.json 里覆盖
 * - 根目录自己的脚本：在根目录 turbo.json 里写 `//#脚本名`
 */
export function buildFixes(reports: ScriptReport[], turboConfig: TurboConfigLookup): Fix[] {
  const fixes = new Fixes(turboConfig)
  const byName = new Map<string, ScriptReport[]>()
  for (const report of reports) {
    if (report.verdict === 'unknown') {
      // 写成带 reason 的对象：判断多半由 agent 写进去，人 review 时要看得到理由
      fixes.packageJson(report.directory, 'unknown').entries[report.script] = {
        category: '<选一种>',
        reason: '<为什么这样判断>',
      }
    }
    if (report.package !== '//') {
      const group = byName.get(report.script)
      if (group) group.push(report)
      else byName.set(report.script, [report])
    } else if (report.verdict === 'suggest' || report.verdict === 'suspicious') {
      // 没声明（suggest）时 patchFor 给出的就是该怎么配
      fixes.turboJson('', report.verdict).entries[`//#${report.script}`] = patchFor(report)
    }
  }
  for (const [name, group] of byName) {
    addSuggestions(fixes, name, group)
    addCorrections(fixes, name, group)
  }
  return fixes.list()
}

/** 还没声明的任务：根目录写多数包需要的配置，需要不同配置的包在自己的 turbo.json 里覆盖 */
function addSuggestions(fixes: Fixes, name: string, group: ScriptReport[]): void {
  const suggested = group.filter((report) => report.verdict === 'suggest')
  if (suggested.length === 0) return
  const rootConfig = majority(suggested.map((report) => desiredTask(report.classification)!))
  const rootKey = JSON.stringify(rootConfig)
  const fix = fixes.turboJson('', 'suggest')
  fix.entries[name] = rootConfig
  for (const report of group) {
    if (report.declared) continue
    const desired = desiredTask(report.classification)
    if (desired && JSON.stringify(desired) !== rootKey) {
      fixes.turboJson(report.directory, 'suggest').entries[name] = desired
    }
    if (report.classification.category === 'unknown') {
      fix.notes.push(
        `${report.package} 的 ${name} 还没判断：加上 ${name} 之后，turbo 也会按这份配置运行它`,
      )
    }
  }
}

/** 配错的任务：所有已声明的同名脚本都错得一样时改根目录，否则在各自包的 turbo.json 里覆盖 */
function addCorrections(fixes: Fixes, name: string, group: ScriptReport[]): void {
  const suspicious = group.filter((report) => report.verdict === 'suspicious')
  if (suspicious.length === 0) return
  // 已声明、且 turbo 里能配（desiredTask 有答案）的同名脚本
  const declared = group.filter(
    (report) => report.declared && desiredTask(report.classification) !== undefined,
  )
  const patches = suspicious.map((report) => patchFor(report))
  const isSamePatch = new Set(patches.map((patch) => JSON.stringify(patch))).size === 1
  if (isSamePatch && suspicious.length === declared.length) {
    const fix = fixes.turboJson('', 'suspicious')
    fix.entries[name] = patches[0]
    fix.notes.push(`${name} 如果写在包自己的 turbo.json 里，改那里`)
    return
  }
  for (const [index, report] of suspicious.entries()) {
    fixes.turboJson(report.directory, 'suspicious').entries[name] = patches[index]
  }
}
