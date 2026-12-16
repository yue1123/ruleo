/**
 * `pnpm ruleo run`：按 SITUATIONS 选做法，从上往下第一条成立的；都不成立时报错。
 *
 * 运行脚本时在包目录里起 `pnpm run <脚本> [参数…]`，stdio 继承。实测这样从任何目录起，cwd、env 和
 * pre / post 钩子都和 `cd 包目录 && pnpm run` 一样；`pnpm --filter` 会多出 npm_config_recursive，
 * INIT_CWD 也跟着起始目录变。
 */

import type { runArguments } from './index.ts'
import type { ScriptEntry } from './search.ts'
import type { Result, Context } from '../../index.ts'

import { pickScript } from './picker.ts'
import { defineRun, UsageError } from '../../index.ts'
import { toEntries, findPackage, resolveEntry, resolvePackage } from './entries.ts'

type RunContext = Context<typeof runArguments>

interface Situation {
  when: (context: RunContext) => boolean
  handle: (context: RunContext) => Promise<Result>
}

const SITUATIONS: Situation[] = [
  // --json 又写了脚本
  {
    when: ({ mode, args }) => mode.json && args.script !== undefined,
    handle: refuseJsonWithScript,
  },
  // --json：列出脚本，写了包就只列这个包的
  { when: ({ mode }) => mode.json, handle: list },
  // 写了包和脚本：直接运行，不提问
  { when: ({ args }) => args.script !== undefined, handle: runNamed },
  // 有终端：打开选择列表，写了的词预先填进搜索框
  { when: ({ terminal }) => terminal !== undefined, handle: pick },
]

export const run = defineRun<typeof runArguments>(async (context) => {
  // 对不上的说明只是不显示，不挡着运行脚本
  const problems = await context.workspace.scriptInfoProblems()
  for (const problem of problems) context.log.warn(problem)
  const situation = SITUATIONS.find(({ when }) => when(context))
  // 都不成立：没有终端（CI、agent、管道）又没写全包和脚本
  return (situation?.handle ?? refuseWithoutTerminal)(context)
})

function refuseJsonWithScript(): Promise<Result> {
  throw new UsageError('--json 只用来列出脚本；要运行就去掉 --json。', {
    code: 'RUN_JSON_WITH_SCRIPT',
  })
}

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

async function runNamed(context: RunContext): Promise<Result> {
  const { args, workspace } = context
  const packages = await workspace.packages()
  // 位置参数按顺序取：写了脚本就一定写了包
  const owner = resolvePackage(packages, args.package ?? '.')
  return execute(context, resolveEntry(owner, args.script ?? ''), packages.length > 1)
}

async function pick(context: RunContext): Promise<Result> {
  const { args, cwd, mode, signal, terminal, workspace } = context
  if (terminal === undefined) return refuseWithoutTerminal(context)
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
  return execute(context, chosen, packages.length > 1)
}

async function refuseWithoutTerminal({ args, workspace }: RunContext): Promise<Result> {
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
  { args, log, foreground }: RunContext,
  { package: owner, script }: ScriptEntry,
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
  const line = `$ ${['pnpm', ...target, 'run', script, ...args.args].map((word) => quote(word)).join(' ')}`
  // 不上色：这行写到 stderr，接着终端的是 stdout，stderr 可能被重定向到文件
  log.info(line)
  try {
    const code = await foreground('pnpm', ['run', script, ...args.args], { cwd: owner.path })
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
