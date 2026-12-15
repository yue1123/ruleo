/**
 * 按脚本名运行各包的同名脚本，汇总成一条子命令的结果。check 内置的子命令共用。
 *
 * 怎么运行（和 @ruleo/lefthook-config 的 typecheck 选法一致）：
 *   1. 仓库根目录有 turbo.json：`turbo run <脚本>`，由 turbo 按依赖顺序调度，没变的包直接命中缓存
 *   2. 没有 turbo，或 turbo.json 里没声明这个任务：在每个有这个脚本的包里 `pnpm run <脚本>`
 *
 * 查哪些包：默认全部，`--changed` 时只有这次改动影响到的（`workspace.affected()`，几条算出来的一致）。
 * monorepo 的根目录不算一个包（它的同名脚本一般是「跑全部包」），除非它本身是应用：没有 turbo，
 * 而且 package.json 的 dependencies 用 workspace: 依赖了子包。
 *
 * 给出的是第一步的结果：通过 / 失败、出错的包、工具的原始输出。解析成逐条 Issue 是以后的事。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'

import type { checkArguments } from './index.ts'
import type { Result, Context, WorkspacePackage } from '../../index.ts'

import { UsageError } from '../../index.ts'

type CheckContext = Context<typeof checkArguments>

/** 一个包里这个脚本跑得怎么样；`output` 只有失败时才带 */
interface PackageRun {
  name: string
  dir: string
  ok: boolean
  output?: string
}

const TURBO_CONFIG_FILES = ['turbo.json', 'turbo.jsonc']

export async function runScript(context: CheckContext, script: string): Promise<Result> {
  const { args, root, workspace } = context
  const all = await workspace.packages()
  const hasTurbo = TURBO_CONFIG_FILES.some((name) => existsSync(path.join(root, name)))
  const affected = args.changed === true ? await affectedNames(context) : undefined
  const targets = all.filter(
    (candidate) =>
      isChecked(candidate, all, hasTurbo) &&
      Object.hasOwn(candidate.scripts, script) &&
      (affected?.has(candidate.name) ?? true),
  )
  if (targets.length === 0) {
    if (affected === undefined) return skipped(script, `没有包提供 ${script} 脚本`)
    return skipped(
      script,
      affected.size === 0 ? '这次改动没有影响到任何包' : `这次改动影响到的包里没有 ${script} 脚本`,
    )
  }
  return exclusive(async () => {
    const isFiltered = affected !== undefined
    const viaTurbo = hasTurbo
      ? await runWithTurbo(context, script, { all, targets, isFiltered })
      : undefined
    const runs = viaTurbo ?? (await runInEachPackage(context, script, targets))
    return toResult(script, viaTurbo === undefined ? 'pnpm' : 'turbo', runs)
  })
}

/** 只在根目录跑一次的脚本（Knip）：`--changed` 时只要有包受影响就跑，结果不按包拆 */
export async function runRootScript(context: CheckContext, script: string): Promise<Result> {
  const { args, workspace } = context
  const all = await workspace.packages()
  const root = all.find((candidate) => candidate.dir === '.')
  if (root === undefined || !Object.hasOwn(root.scripts, script)) {
    return skipped(script, `根目录的 package.json 没有 ${script} 脚本`)
  }
  if (args.changed === true) {
    const affected = await affectedNames(context)
    if (affected.size === 0) return skipped(script, '这次改动没有影响到任何包')
  }
  return exclusive(async () =>
    toResult(script, 'pnpm', await runInEachPackage(context, script, [root])),
  )
}

async function affectedNames({ workspace }: CheckContext): Promise<Set<string>> {
  const { packages } = await workspace.affected()
  return new Set(packages.map((item) => item.name))
}

/** 这个包的脚本要不要由 check 运行：子包都要；根目录见文件开头 */
function isChecked(
  candidate: WorkspacePackage,
  all: WorkspacePackage[],
  hasTurbo: boolean,
): boolean {
  if (candidate.dir !== '.' || all.length === 1) return true
  if (hasTurbo) return false
  const { dependencies } = candidate.manifest
  return (
    typeof dependencies === 'object' &&
    dependencies !== null &&
    Object.values(dependencies).some((specifier) => String(specifier).startsWith('workspace:'))
  )
}

function skipped(script: string, reason: string): Result {
  return { ok: true, text: `  跳过：${reason}`, data: { script, skipped: reason, packages: [] } }
}

function toResult(script: string, runner: 'pnpm' | 'turbo', runs: PackageRun[]): Result {
  const failed = runs.filter((run) => !run.ok)
  return {
    ok: failed.length === 0,
    issues: failed.map((run) => ({
      message: `按下面的输出修复 ${label(run)}的 ${script} 报错。`,
    })),
    data: { script, runner, packages: runs },
    text: failed.map((run) => `  ${label(run)}：\n${indent(run.output ?? '')}`).join('\n'),
  }
}

function label({ name, dir }: PackageRun): string {
  return dir === '.' ? `根目录（${name}）` : `${dir}（${name}）`
}

function indent(text: string): string {
  return text
    .trimEnd()
    .split('\n')
    .map((line) => (line === '' ? '' : `    ${line}`))
    .join('\n')
}

/**
 * 经 turbo 运行。turbo.json 里没声明这个任务时返回 undefined，由调用方改成逐包运行。
 * `--output-logs=errors-only` 只打印失败任务的输出，`--log-prefix=task` 让每行带上 `包名:脚本: `，据此认出是哪个包。
 */
async function runWithTurbo(
  { root, signal }: CheckContext,
  script: string,
  {
    all,
    targets,
    isFiltered,
  }: { all: WorkspacePackage[]; targets: WorkspacePackage[]; isFiltered: boolean },
): Promise<PackageRun[] | undefined> {
  const binary = path.join(root, 'node_modules/.bin/turbo')
  if (!existsSync(binary)) {
    throw new UsageError(
      '在仓库根目录安装 turbo（pnpm add -Dw turbo）：有 turbo.json 却没有装 turbo。',
      { code: 'CHECK_TURBO_NOT_FOUND' },
    )
  }
  const parameters = [
    'run',
    script,
    '--continue',
    '--output-logs=errors-only',
    '--log-prefix=task',
    '--log-order=grouped',
    // 按目录选包：包名里可能有 turbo 的 filter 语法认的字符
    ...(isFiltered ? targets.map((target) => `--filter={./${target.dir}}`) : []),
  ]
  const { code, output } = await capture(binary, parameters, { cwd: root, signal })
  if (code !== 0 && output.includes('Could not find task')) return undefined

  const logs = new Map<string, string[]>()
  const failed = new Set<string>()
  for (const line of output.split('\n')) {
    for (const { name } of all) {
      const log = `${name}:${script}: `
      if (line.startsWith(log)) {
        logs.set(name, [...(logs.get(name) ?? []), line.slice(log.length)])
        failed.add(name)
      } else if (line.startsWith(`${name}#${script}: `)) {
        failed.add(name)
      }
    }
  }
  if (code !== 0 && failed.size === 0) {
    throw new UsageError(
      `turbo run ${script} 没有跑起来，按它的报错修好后重试：\n${output.trim()}`,
      { code: 'CHECK_TURBO_FAILED' },
    )
  }
  // 失败的可能是要查的包依赖的包（任务的 dependsOn 会把它们带进来），一起列出
  const reported = all.filter((item) => targets.includes(item) || failed.has(item.name))
  return reported.map(({ name, dir }) =>
    failed.has(name)
      ? { name, dir, ok: false, output: cleanTurboLog(logs.get(name) ?? []) }
      : { name, dir, ok: true },
  )
}

/**
 * 只留工具自己的输出：去掉 turbo 加的第一行（cache miss, executing …），
 * 以及 turbo 经 pnpm 运行脚本时 pnpm 打印的开头（> 包名 脚本、> 命令）和结尾（ELIFECYCLE）。
 */
function cleanTurboLog(lines: string[]): string {
  const kept = lines.filter(
    (line) => !/^cache (?:miss|hit|bypass)/u.test(line) && !/^\s*ELIFECYCLE\s/u.test(line),
  )
  // 开头连着的空行和 `> ` 行是 pnpm 的；正文里以 > 开头的行（代码片段的行标记）不动
  const start = kept.findIndex((line) => line.trim() !== '' && !line.startsWith('> '))
  return kept.slice(Math.max(0, start)).join('\n').trim()
}

/** 逐包运行时同时最多跑几个包：工具自己多半也是并发的 */
const MAX_PARALLEL_PACKAGES = 4

/** 逐包运行：每个包里 `pnpm run <脚本>`，同时跑几个 */
async function runInEachPackage(
  { signal }: CheckContext,
  script: string,
  targets: WorkspacePackage[],
): Promise<PackageRun[]> {
  const runs = new Map<WorkspacePackage, PackageRun>()
  const queue = [...targets]
  const worker = async (): Promise<void> => {
    for (let target = queue.shift(); target !== undefined; target = queue.shift()) {
      const { name, dir } = target
      // --silent：不要 pnpm 自己的那几行（> 包名 脚本、ELIFECYCLE），只留工具的输出
      // 有意一个一个等：每个 worker 同时只跑一个包，并发数由 worker 的个数决定

      const { code, output } = await capture('pnpm', ['--silent', 'run', script], {
        cwd: target.path,
        signal,
      })
      runs.set(target, code === 0 ? { name, dir, ok: true } : { name, dir, ok: false, output })
    }
  }
  const limit = Math.max(1, Math.min(MAX_PARALLEL_PACKAGES, availableParallelism()))
  await Promise.all(Array.from({ length: Math.min(targets.length, limit) }, worker))
  return targets.flatMap((target) => runs.get(target) ?? [])
}

/** 起一个子进程，把 stdout 和 stderr 按到达的顺序收在一起；只有起不来（没装）才算出错 */
function capture(
  command: string,
  parameters: string[],
  options: { cwd: string; signal: AbortSignal },
): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, parameters, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const collect = (chunk: string): void => {
      output += chunk
    }
    child.stdout.setEncoding('utf8').on('data', collect)
    child.stderr.setEncoding('utf8').on('data', collect)
    child.on('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'ENOENT'
          ? new UsageError(`先安装 ${path.basename(command)}：check 要用它运行各包的脚本。`, {
              cause: error,
              code: 'CHECK_TOOL_NOT_FOUND',
            })
          : error,
      )
    })
    child.on('close', (code) => {
      // 被信号结束时没有退出码，算失败
      resolve({ code: code === null ? 1 : code, output })
    })
  })
}

/**
 * 内置的子命令一个一个跑，不同时起：每个都会用满 CPU（turbo、vitest 自己就是并发的），
 * 叠在一起只会互相拖慢，还会让测试超时。所以排在后面的，耗时里包含等前面的时间。
 */
const state: { last: Promise<void> } = { last: Promise.resolve() }

function exclusive<Value>(task: () => Promise<Value>): Promise<Value> {
  const result = runAfter(state.last, task)
  state.last = settled(result)
  return result
}

async function runAfter<Value>(
  previous: Promise<void>,
  task: () => Promise<Value>,
): Promise<Value> {
  await previous
  return task()
}

/** 前一项失败不影响后面的排队：失败由它自己的调用方处理 */
async function settled(promise: Promise<unknown>): Promise<void> {
  try {
    await promise
  } catch {
    // 见上
  }
}
