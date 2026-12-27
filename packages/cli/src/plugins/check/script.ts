/**
 * 按脚本名运行各包的同名脚本，汇总成一条子命令的结果。check 内置的子命令共用。
 *
 * 怎么运行（和 @ruleo/lefthook-config 的 typecheck 选法一致）：
 *   1. 仓库根目录有 turbo.json：经 turbo 运行，由 turbo 按依赖顺序调度，没变的包直接命中缓存
 *   2. 没有 turbo，或 turbo 没有安排某个包的这个任务（turbo.json 里没声明、只给别的包声明了）：
 *      在那些包里 `pnpm run <脚本>`。不能确认跑过的包不算通过
 *
 * 查哪些包：默认全部，`--changed` 时只有这次改动影响到的（`workspace.affected()`，几条算出来的一致）。
 * monorepo 的根目录不算一个包（它的同名脚本一般是「跑全部包」），除非它本身是应用：没有 turbo，
 * 而且 package.json 的 dependencies 用 workspace: 依赖了子包；或者 turbo.json 里声明了 `//#脚本名`。
 *
 * 给出的是第一步的结果：通过 / 失败、出错的包、工具的原始输出。解析成逐条 Issue 是以后的事。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { stripVTControlCharacters } from 'node:util'
import { constants, availableParallelism } from 'node:os'

import type { checkArguments } from './index.ts'
import type { Result, Context, WorkspacePackage } from '../../index.ts'

import { isRecord, UsageError } from '../../index.ts'

type CheckContext = Context<typeof checkArguments>

/** 一个包里这个脚本跑得怎么样；`output` 只有失败、或者通过但有警告时才带 */
interface PackageRun {
  name: string
  dir: string
  /** 失败的是 turbo 先跑的另一个任务（`dependsOn` 带进来的）时，写它的名字 */
  script?: string
  ok: boolean
  output?: string
}

interface ScriptOptions {
  /**
   * 这个脚本的工具会报警告、退出码却是 0（漏翻译、没人用的文件）：通过时也看输出，有警告就留下来。
   * 其他脚本不看：警告已经算失败（lint），或输出里的字是项目自己打印的（test）
   */
  hasWarnings?: boolean
}

/** 工具汇总里的警告数：x18n 的 `8 warnings`、stylelint 和 dependency-cruiser 的 `(0 errors, 1 warnings)` */
const WARNING_COUNT = /\b(?<count>[1-9]\d*) warnings?\b/u

const TURBO_CONFIG_FILES = ['turbo.json', 'turbo.jsonc']

export async function runScript(
  context: CheckContext,
  script: string,
  { hasWarnings = false }: ScriptOptions = {},
): Promise<Result> {
  const { args, root, workspace } = context
  const all = await workspace.packages()
  const hasTurbo = TURBO_CONFIG_FILES.some((name) => existsSync(path.join(root, name)))
  const affected = args.changed === true ? await affectedNames(context) : undefined
  const isWanted = (candidate: WorkspacePackage): boolean =>
    Object.hasOwn(candidate.scripts, script) && (affected?.has(candidate.name) ?? true)
  const targets = all.filter(
    (candidate) => isChecked(candidate, all, hasTurbo) && isWanted(candidate),
  )
  // monorepo 根目录的同名脚本不算，除非 turbo.json 里声明了 //#脚本名：有没有声明，turbo 安排任务时才知道
  const declaredOnly = all.filter(
    (candidate) =>
      hasTurbo && candidate.dir === '.' && !targets.includes(candidate) && isWanted(candidate),
  )
  const nothingToRun = (): Result => {
    if (affected === undefined) return skipped(script, `没有包提供 ${script} 脚本`)
    return skipped(
      script,
      affected.size === 0 ? '这次改动没有影响到任何包' : `这次改动影响到的包里没有 ${script} 脚本`,
    )
  }
  if (targets.length + declaredOnly.length === 0) return nothingToRun()
  return exclusive(context, async () => {
    const viaTurbo = hasTurbo
      ? await runWithTurbo(context, script, {
          all,
          wanted: [...declaredOnly, ...targets],
          hasWarnings,
        })
      : []
    const confirmed = new Set(
      viaTurbo.filter((item) => item.script === undefined).map((item) => item.dir),
    )
    const rest = targets.filter((target) => !confirmed.has(target.dir))
    const runs = [...viaTurbo, ...(await runInEachPackage(context, script, rest, { hasWarnings }))]
    if (runs.length === 0) return nothingToRun()
    const runner = viaTurbo.length === 0 ? 'pnpm' : rest.length === 0 ? 'turbo' : 'mixed'
    const order = all.map((item) => item.dir)
    warnAbout(context, script, runs)
    return toResult(
      script,
      runner,
      runs.toSorted((left, right) => order.indexOf(left.dir) - order.indexOf(right.dir)),
    )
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
  return exclusive(context, async () =>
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
    isRecord(dependencies) &&
    Object.values(dependencies).some((specifier) => String(specifier).startsWith('workspace:'))
  )
}

function skipped(script: string, reason: string): Result {
  return { ok: true, text: `  跳过：${reason}`, data: { script, skipped: reason, packages: [] } }
}

/** 通过但有警告的包：打一条警告，状态行就是 ⚠ 而不是 ✓，退出码不变 */
function warnAbout({ log }: CheckContext, script: string, runs: PackageRun[]): void {
  for (const run of runs) {
    if (!run.ok || run.output === undefined) continue
    const count = WARNING_COUNT.exec(run.output)?.groups?.count ?? ''
    log.warn(`${label(run)}的 ${run.script ?? script} 通过了，但有 ${count} 个警告`)
  }
}

/** 通过的包：有警告时带上输出 */
function passed(run: { name: string; dir: string }, output: string | undefined): PackageRun {
  return output !== undefined && WARNING_COUNT.test(output)
    ? { ...run, ok: true, output }
    : { ...run, ok: true }
}

/** 这次是怎么跑的；`mixed` 是一部分包经 turbo、turbo 没有安排的包用 pnpm */
type Runner = 'mixed' | 'pnpm' | 'turbo'

function toResult(script: string, runner: Runner, runs: PackageRun[]): Result {
  const failed = runs.filter((run) => !run.ok)
  return {
    ok: failed.length === 0,
    issues: failed.map((run) => ({
      message: `按下面的输出修复 ${label(run)}的 ${run.script ?? script} 报错。`,
    })),
    data: { script, runner, packages: runs },
    text: runs
      .filter((run) => run.output !== undefined)
      .map((run) => {
        const other = run.script === undefined ? '' : `的 ${run.script}`
        return `  ${label(run)}${other}：\n${indent(run.output ?? '')}`
      })
      .join('\n'),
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

/** turbo 安排要跑的一个任务 */
interface TurboTask {
  /** `包名#脚本名`；单包仓库里 turbo 只写脚本名 */
  id: string
  script: string
  /** 包目录，写法和 `WorkspacePackage.dir` 一致 */
  dir: string
}

/**
 * turbo 会跑哪些任务，包括 `dependsOn` 带进来的。turbo.json 里没声明这个任务时是空的。
 * 先问清楚再跑：turbo 不会提醒哪个包没有安排上，只看它的退出码和日志，没跑的包会被当成通过。
 */
async function plannedTasks(
  binary: string,
  { root, signal }: CheckContext,
  script: string,
): Promise<TurboTask[]> {
  const parameters = ['run', script, '--dry=json', '--no-color']
  const { code, stdout, output } = await capture(binary, parameters, { cwd: root, signal })
  if (code !== 0) {
    if (output.includes('Could not find task')) return []
    throw turboFailed(script, '没有跑起来', output)
  }
  const { tasks } = JSON.parse(stdout) as {
    tasks: { taskId: string; task: string; command: string; directory?: string }[]
  }
  return tasks
    .filter((task) => task.command !== '<NONEXISTENT>')
    .map(({ taskId, task, directory }) => ({
      id: taskId,
      script: task,
      // 根目录是空字符串，单包仓库里没有这个字段
      dir: directory === undefined || directory === '' ? '.' : directory.replaceAll('\\', '/'),
    }))
}

function turboFailed(script: string, problem: string, output: string): UsageError {
  return new UsageError(
    `turbo run ${script} ${problem}，按它的报错修好后重试：\n${output.trim()}`,
    { code: 'CHECK_TURBO_FAILED' },
  )
}

/**
 * 经 turbo 运行，只给出确实跑过的包，加上失败的其他任务；`wanted` 里 turbo 没有安排的不在结果里，由调用方处理。
 * `--output-logs=errors-only` 只打印失败任务的输出（要看警告时用 full，命中缓存的也会重放），`--log-prefix=task` 让每行带上 `包名:脚本: `，据此认出是哪个任务。
 */
async function runWithTurbo(
  context: CheckContext,
  script: string,
  {
    all,
    wanted,
    hasWarnings,
  }: { all: WorkspacePackage[]; wanted: WorkspacePackage[]; hasWarnings: boolean },
): Promise<PackageRun[]> {
  const { root, signal, progress } = context
  const binary = path.join(root, 'node_modules/.bin/turbo')
  if (!existsSync(binary)) {
    throw new UsageError(
      '在仓库根目录安装 turbo（pnpm add -Dw turbo）：有 turbo.json 却没有装 turbo。',
      { code: 'CHECK_TURBO_NOT_FOUND' },
    )
  }
  const planned = await plannedTasks(binary, context, script)
  const isWanted = (task: TurboTask): boolean =>
    task.script === script && wanted.some((item) => item.dir === task.dir)
  const selected = planned.filter((task) => isWanted(task))
  if (selected.length === 0) return []
  const parameters = [
    'run',
    // 直接写任务的全名，不用 --filter 选：目录、包名里可能有 filter 语法认的字符
    ...selected.map((task) => task.id),
    '--continue',
    `--output-logs=${hasWarnings ? 'full' : 'errors-only'}`,
    '--log-prefix=task',
    '--log-order=grouped',
    // 设了 FORCE_COLOR 时前缀里会夹着颜色码，认不出来
    '--no-color',
  ]
  const { code, stdout, output } = await progress(
    `经 turbo 在 ${String(selected.length)} 个包里运行 ${script}`,
    () => capture(binary, parameters, { cwd: root, signal }),
  )
  const lines = stdout.split('\n')
  const logOf = ({ id }: TurboTask): string => {
    const prefix = `${id.replace('#', ':')}: `
    return cleanTurboLog(
      lines.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length)),
    )
  }
  const passedRun = (task: TurboTask): PackageRun =>
    passed(
      { name: nameOf(all, task.dir, task.id), dir: task.dir },
      hasWarnings ? logOf(task) : undefined,
    )
  if (code === 0) return selected.map((task) => passedRun(task))

  // 哪些任务失败看 turbo 最后的汇总。没有汇总是没跑起来；数目对不上是中途被结束（内存不够等），
  // 没轮到的任务也不在失败的里面，不能说它们通过了
  const counts = /^\s*Tasks:\s+(?<successful>\d+) successful, (?<total>\d+) total/mu.exec(
    stdout,
  )?.groups
  if (counts === undefined) throw turboFailed(script, '没有跑起来', output)
  const failedLine = /^\s*Failed:\s+(?<ids>.+)$/mu.exec(stdout)?.groups?.ids ?? ''
  const failedIds = new Set(failedLine.split(',').map((id) => id.trim()))
  const failed = planned.filter(
    // 单包仓库里任务名只有脚本名，汇总里却写成 //#脚本名
    ({ id }) => failedIds.has(id) || failedIds.has(`//#${id}`),
  )
  if (failed.length === 0 || Number(counts.successful) + failed.length !== Number(counts.total)) {
    throw turboFailed(script, '没有跑完', output)
  }

  return planned
    .filter((task) => isWanted(task) || failed.includes(task))
    .map((task) => {
      if (!failed.includes(task)) return passedRun(task)
      return {
        name: nameOf(all, task.dir, task.id),
        dir: task.dir,
        ...(task.script !== script && { script: task.script }),
        ok: false,
        output: logOf(task),
      }
    })
}

function nameOf(all: WorkspacePackage[], directory: string, fallback: string): string {
  return all.find((item) => item.dir === directory)?.name ?? fallback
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
  { signal, progress }: CheckContext,
  script: string,
  targets: WorkspacePackage[],
  { hasWarnings = false }: ScriptOptions = {},
): Promise<PackageRun[]> {
  if (targets.length === 0) return []
  const runs = new Map<WorkspacePackage, PackageRun>()
  const queue = [...targets]
  const worker = async (): Promise<void> => {
    for (let target = queue.shift(); target !== undefined; target = queue.shift()) {
      const { name, dir } = target
      // --silent：不要 pnpm 自己的那几行（> 包名 脚本、ELIFECYCLE），只留工具的输出。
      // 它连 pnpm 自己的报错（Node 版本不对等）也不打印，所以失败又没有输出时要说明到哪里看
      // 有意一个一个等：每个 worker 同时只跑一个包，并发数由 worker 的个数决定

      const { code, ending, output } = await capture('pnpm', ['--silent', 'run', script], {
        cwd: target.path,
        signal,
      })
      const explained =
        output.trim() === '' || isShellNotice(code, output)
          ? `在 ${dir === '.' ? '根目录' : dir} 里运行 pnpm run ${script} 看原因：它${ending}，没有任何输出。\n`
          : output
      runs.set(
        target,
        code === 0
          ? passed({ name, dir }, hasWarnings ? output : undefined)
          : { name, dir, ok: false, output: explained },
      )
    }
  }
  const limit = Math.max(1, Math.min(MAX_PARALLEL_PACKAGES, availableParallelism()))
  const [first] = targets
  const where =
    targets.length === 1 && first?.dir === '.' ? '根目录' : ` ${String(targets.length)} 个包里`
  await progress(`在${where}运行 ${script}`, () =>
    Promise.all(Array.from({ length: Math.min(targets.length, limit) }, worker)),
  )
  return targets.flatMap((target) => runs.get(target) ?? [])
}

/** shell 发现它起的命令被信号结束时打印的那一行：dash 只写 `Killed`，bash 前面还有脚本名、行号和进程号 */
const SHELL_NOTICE =
  /^(?:.+: line \d+:\s+\d+ )?(?:Aborted|Bus error|Killed|Segmentation fault|Terminated)\b.*$/u

/**
 * 输出里只有 shell 的那一行：有的 pnpm 是一个 shell 脚本，由它再起真正的 pnpm（CI 里 pnpm/action-setup 装的就是）。
 * 这时看到的是 shell 的退出码 128 + 信号编号，和没有输出一样要说明到哪里看
 */
function isShellNotice(code: number, output: string): boolean {
  return signalOf(code) !== undefined && SHELL_NOTICE.test(output.trim())
}

/** shell 用 128 + 信号编号当退出码，换回信号名；不是这种退出码时是 undefined */
function signalOf(code: number): string | undefined {
  return Object.entries(constants.signals).find(([, number]) => code === 128 + number)?.[0]
}

interface Captured {
  code: number
  /** 怎么结束的，拼进报错里：「以退出码 1 结束」「被信号 SIGKILL 结束」 */
  ending: string
  /** 两份都去掉了颜色码：要按行首认前缀，也要能放进 `--json` */
  stdout: string
  /** stdout 和 stderr 按到达的顺序收在一起 */
  output: string
}

/** 起一个子进程，收下它的输出；只有起不来（没装）才算出错 */
function capture(
  command: string,
  parameters: string[],
  options: { cwd: string; signal: AbortSignal },
): Promise<Captured> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, parameters, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let output = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk
      output += chunk
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk
    })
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
    child.on('close', (code, interrupted) => {
      const signal = code === null ? String(interrupted) : signalOf(code)
      resolve({
        // 被信号结束时没有退出码，算失败
        code: code === null ? 1 : code,
        ending: signal === undefined ? `以退出码 ${String(code)} 结束` : `被信号 ${signal} 结束`,
        stdout: stripVTControlCharacters(stdout),
        output: stripVTControlCharacters(output),
      })
    })
  })
}

/**
 * 内置的子命令一个一个跑，不同时起：turbo、vitest 自己就是并发的，叠在一起负载更高，项目的 turbo
 * 并发数没有调低（默认 10）时测试更容易超时，省下的时间却不多：大半花在 test 上。实测见 docs/cli/roadmap.md。
 * 所以排在后面的，耗时里包含等前面的时间。
 */
const state: { last: Promise<unknown> } = { last: Promise.resolve() }

function exclusive<Value>(context: CheckContext, task: () => Promise<Value>): Promise<Value> {
  const result = runAfter(context, state.last, task)
  state.last = result
  return result
}

/** 前一项失败也接着跑：失败由它自己的调用方处理 */
async function runAfter<Value>(
  { progress }: CheckContext,
  previous: Promise<unknown>,
  task: () => Promise<Value>,
): Promise<Value> {
  await progress('等前面的检查跑完', () => Promise.allSettled([previous]), { waiting: true })
  return task()
}
