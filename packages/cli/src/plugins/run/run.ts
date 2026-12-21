/**
 * `pnpm ruleo run`：`--json` 时列出脚本；写了包和脚本时直接运行；只写 `-` 或 `_` 时再运行一次上一次的；
 * 没写全又有终端时打开选择列表，没有终端时报错。运行之前记下这次运行的是什么（`history.ts`）。
 *
 * 运行脚本时在包目录里起 `pnpm run <脚本> [参数…]`，stdio 继承。实测这样从任何目录起，cwd、env 和
 * pre / post 钩子都和 `cd 包目录 && pnpm run` 一样；`pnpm --filter` 会多出 npm_config_recursive，
 * INIT_CWD 也跟着起始目录变。
 */

import type { runArguments } from './index.ts'
import type { ScriptEntry } from './search.ts'
import type { Result, Context, Terminal } from '../../index.ts'

import { pickScript } from './picker.ts'
import { defineRun, UsageError } from '../../index.ts'
import { readLastRun, recordLastRun } from './history.ts'
import { toEntries, findPackage, resolveEntry, resolvePackage } from './entries.ts'

type RunContext = Context<typeof runArguments>

export const run = defineRun<typeof runArguments>(async (context) => {
  const { args, log, mode, terminal, workspace } = context
  // 对不上的说明只是不显示，不挡着运行脚本
  const problems = await workspace.scriptInfoProblems()
  for (const problem of problems) log.warn(problem)
  // 写 - 或 _ 时再运行一次上一次的：`-` 照 `cd -`，`_` 给不方便打 `-` 的时候用
  const isRerun = args.package === '-' || args.package === '_'
  if (mode.json) {
    if (!isRerun && args.script === undefined) return list(context)
    throw new UsageError('--json 只用来列出脚本；要运行就去掉 --json。', {
      code: 'RUN_JSON_WITH_SCRIPT',
    })
  }
  // 写了包和脚本、或者要再运行一次：直接运行，不提问
  if (isRerun) return rerun(context)
  if (args.script !== undefined) return runNamed(context, args.script)
  // 没有终端（CI、agent、管道）又没写全包和脚本
  if (terminal === undefined) return refuseWithoutTerminal(context)
  return pick(context, terminal)
})

/** 列出脚本，写了包就只列这个包的 */
async function list({ args, workspace }: RunContext): Promise<Result> {
  const packages = await workspace.packages()
  const scope = args.package === undefined ? packages : [resolvePackage(packages, args.package)]
  const data = toEntries(scope).map(({ package: { name, dir }, script, command, description }) => ({
    package: name,
    dir,
    script,
    command,
    description,
  }))
  return { ok: true, data }
}

async function runNamed(context: RunContext, script: string): Promise<Result> {
  const { args, workspace } = context
  const packages = await workspace.packages()
  // 位置参数按顺序取：写了脚本就一定写了包
  const owner = resolvePackage(packages, args.package ?? '.')
  return execute(context, resolveEntry(owner, script), args.args, packages.length > 1)
}

/**
 * 再运行一次这个仓库上一次运行的脚本：后面写了参数就换成这次的，没写就用上次的。
 * `-` 后面的词都是给脚本的参数：位置参数按顺序填，`-- x` 的 x 会填进 `<script>`
 */
async function rerun(context: RunContext): Promise<Result> {
  const { args, root, workspace } = context
  const last = await readLastRun(root)
  if (last === undefined) {
    throw new UsageError(
      '先运行一次脚本：pnpm ruleo run 打开列表，或 pnpm ruleo run <包> <脚本>。这个仓库里还没有用 ruleo run 运行过，没有可以再运行的。',
      { code: 'RUN_NO_HISTORY' },
    )
  }
  const packages = await workspace.packages()
  const entry = resolveEntry(resolvePackage(packages, last.dir), last.script)
  const given = args.script === undefined ? args.args : [args.script, ...args.args]
  const scriptArguments = given.length > 0 ? given : last.args
  return execute(context, entry, scriptArguments, packages.length > 1)
}

/** 打开选择列表，写了的词预先填进搜索框 */
async function pick(context: RunContext, terminal: Terminal): Promise<Result> {
  const { args, cwd, log, mode, signal, workspace } = context
  const packages = await workspace.packages()
  const current = await workspace.packageOf(cwd)
  const chosen = await pickScript(toEntries(packages), {
    terminal,
    query: args.package ?? '',
    color: mode.color,
    currentPackage: current?.name,
    signal,
  })
  // 取消（Esc、Ctrl+C）：和在 shell 里按 Ctrl+C 一样以 130 退出，什么都不输出
  if (chosen === undefined) return { ok: false, exitCode: 130 }
  // 选出来的才给：下次照着敲（写进脚本、交给 agent）就不用再选。列表只在有终端时打开，agent、CI、--json 里不会有这一行
  log.info(`下次直接运行：${directCommand(chosen, args.args)}`)
  return execute(context, chosen, args.args, packages.length > 1)
}

/** 不经列表、直接运行同一个脚本的 ruleo 命令。包写名字；根目录写 `.`，没写 name 的包写目录 */
function directCommand({ package: owner, script }: ScriptEntry, scriptArguments: string[]): string {
  const target = owner.isRoot ? '.' : owner.isUnnamed === true ? owner.dir : owner.name
  // 包名、脚本名以 - 开头时会被当成参数：前面加 `--`，后面的都按位置参数填
  const positionals = [target, script].some((word) => word.startsWith('-'))
    ? ['--', target, script, ...scriptArguments]
    : [target, script, ...(scriptArguments.length === 0 ? [] : ['--', ...scriptArguments])]
  return ['pnpm', 'ruleo', 'run', ...positionals].map((word) => quote(word)).join(' ')
}

async function refuseWithoutTerminal({ args, workspace }: RunContext): Promise<never> {
  const owner =
    args.package === undefined ? undefined : findPackage(await workspace.packages(), args.package)
  const scripts = Object.keys(owner?.scripts ?? {})
  throw new UsageError(
    owner === undefined || scripts.length === 0
      ? '写明要运行的包和脚本：pnpm ruleo run <包> <脚本>。没有终端（CI、agent、管道）时不能用选择列表，pnpm ruleo run --json 列出所有脚本。'
      : `写上脚本名：pnpm ruleo run ${args.package ?? owner.dir} <脚本>，${owner.name} 的脚本有 ${scripts.join('、')}。`,
    { code: 'RUN_NO_TERMINAL' },
  )
}

/**
 * 先在 stderr 打一行等价的命令（从仓库里哪个目录都能照着敲），再把终端交给 `pnpm run`，按它的退出码退出。
 * `isWorkspace`：不是 monorepo 时根目录不能写 `pnpm -w`
 */
async function execute(
  { log, root, foreground }: RunContext,
  { package: owner, script }: ScriptEntry,
  scriptArguments: string[],
  isWorkspace: boolean,
): Promise<Result> {
  // pnpm 10 把脚本名后面的词原样交给脚本，`--` 也不例外：这里再加 `--`，脚本就会收到它
  const target = owner.isRoot
    ? isWorkspace
      ? ['-w']
      : []
    : owner.isUnnamed === true
      ? ['-C', owner.path]
      : ['--filter', owner.name]
  const line = `$ ${['pnpm', ...target, 'run', script, ...scriptArguments].map((word) => quote(word)).join(' ')}`
  // 不上色：这行写到 stderr，接着终端的是 stdout，stderr 可能被重定向到文件
  log.info(line)
  // 运行之前记：失败了、按 Ctrl+C 停下的，正是最常要再运行的。记不下来不挡着运行
  try {
    await recordLastRun(root, { dir: owner.dir, script, args: scriptArguments })
  } catch (error) {
    log.debug(`没记下这次运行，pnpm ruleo run - 用不了：${String(error)}`)
  }
  try {
    const code = await foreground('pnpm', ['run', script, ...scriptArguments], { cwd: owner.path })
    return { ok: code === 0, exitCode: code }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw new UsageError('先安装 pnpm：ruleo run 用它运行脚本。', {
      cause: error,
      code: 'RUN_PNPM_NOT_FOUND',
    })
  }
}

/** 照着敲也对：带空格、引号这类字符的词加单引号 */
function quote(word: string): string {
  return /^[\w%+,./:=@-]+$/u.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`
}
