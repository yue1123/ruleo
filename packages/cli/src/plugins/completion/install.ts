/** 把补全脚本写进家目录，在 shell 的启动文件里引用它。只新增和更新 ruleo 自己的那几行，不动启动文件里别的内容 */

import path from 'node:path'
import { homedir } from 'node:os'
import { constants, existsSync, accessSync } from 'node:fs'
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'

import type { completionArguments } from './index.ts'

import { SHELLS } from './index.ts'
import { defineRun, UsageError } from '../../index.ts'
import { FISH_SCRIPT, POSIX_SCRIPT } from './scripts.ts'

type Shell = (typeof SHELLS)[number]
type PosixShell = Exclude<Shell, 'fish'>
type Environment = Readonly<Record<string, string | undefined>>

/** 写了什么：`created` 新建了文件，`updated` 改了已有的，`unchanged` 本来就是这样 */
type Change = 'created' | 'updated' | 'unchanged'

/** 没有权限写、或在只读的文件系统上 */
const READ_ONLY = new Set(['EACCES', 'EPERM', 'EROFS'])

interface Written {
  /** `script`：整个文件都是 ruleo 的补全脚本；`startup`：使用者的启动文件，只加了引用脚本的几行 */
  role: 'script' | 'startup'
  /** 绝对路径 */
  path: string
  change: Change
}

/** 启动文件里引用 ~/.ruleorc 的那几行；认的是 `.ruleorc` 这个名字，使用者自己挪了位置、改了写法也不再加 */
const SOURCE_LINES = `# ruleo 的命令补全（ruleo completion 加的）
[ -f "$HOME/.ruleorc" ] && . "$HOME/.ruleorc"
`

export const run = defineRun<typeof completionArguments>(async ({ args, env, log, mode }) => {
  // 别的命令不支持 --patch 时只是不给补丁；这里照常执行就会真的改启动文件，和「只看改法」的意思相反
  if (mode.patch) {
    throw new UsageError('去掉 --patch：装补全要写家目录里的文件，不能只输出补丁。', {
      code: 'COMPLETION_PATCH_UNSUPPORTED',
    })
  }
  const shell = args.shell ?? detectShell(env.SHELL)
  const home = homedir()
  const written =
    shell === 'fish' ? [await installFish(env, home)] : await installPosix(shell, env, home)

  if (!isRuleoOnPath(env.PATH)) {
    log.warn(
      'PATH 里没有 ruleo，补全暂时用不上：补全只对直接敲的 ruleo 生效，用 pnpm add -g @ruleo/cli 全局安装后就能用。',
    )
  }
  const lines = written.map((each) => describe(each, home))
  const startup = written.find((each) => each.role === 'startup')
  const activate =
    startup === undefined
      ? '新开一个 fish 就能用'
      : `新开一个终端，或运行 source ${tilde(startup.path, home)} 生效`
  lines.push('', `${activate}：敲 ruleo 再按 Tab，补命令、子命令和参数。`)
  return { ok: true, data: { shell, files: written }, text: lines.join('\n') }
})

function detectShell(variable: string | undefined): Shell {
  const name = path.basename(variable ?? '')
  const shell = SHELLS.find((each) => each === name)
  if (shell !== undefined) return shell
  throw new UsageError(
    `加上 --shell ${SHELLS.join('|')} 指明给哪个 shell 装：${variable === undefined || variable === '' ? '没有 SHELL 环境变量' : `从 SHELL 环境变量（${variable}）认不出是哪个`}，ruleo 只支持这三个。`,
  )
}

async function installPosix(
  shell: PosixShell,
  environment: Environment,
  home: string,
): Promise<Written[]> {
  const script = path.join(home, '.ruleorc')
  const startup = startupFile(shell, environment, home)
  return [
    { role: 'script', path: script, change: await replaceFile(script, POSIX_SCRIPT) },
    { role: 'startup', path: startup, change: await appendOnce(startup) },
  ]
}

/**
 * zsh 读 `$ZDOTDIR/.zshrc`。macOS 的终端开的 bash 是登录 shell，只读 ~/.bash_profile、~/.bash_login、~/.profile 里
 * 第一个存在的：加在已有的那个里；一个都没有才新建 ~/.bash_profile，不然新建的会让 bash 不再读原来的 ~/.profile
 */
function startupFile(shell: PosixShell, environment: Environment, home: string): string {
  if (shell === 'zsh') return path.join(nonEmpty(environment.ZDOTDIR) ?? home, '.zshrc')
  if (process.platform !== 'darwin') return path.join(home, '.bashrc')
  const candidates = ['.bash_profile', '.bash_login', '.profile'].map((name) =>
    path.join(home, name),
  )
  return candidates.find((candidate) => existsSync(candidate)) ?? path.join(home, '.bash_profile')
}

async function installFish(environment: Environment, home: string): Promise<Written> {
  const config = nonEmpty(environment.XDG_CONFIG_HOME) ?? path.join(home, '.config')
  const file = path.join(config, 'fish', 'completions', 'ruleo.fish')
  await mkdir(path.dirname(file), { recursive: true })
  return { role: 'script', path: file, change: await replaceFile(file, FISH_SCRIPT) }
}

/** 整个文件都是 ruleo 的：内容不同就覆盖 */
async function replaceFile(file: string, content: string): Promise<Change> {
  const existing = await readOptional(file)
  if (existing === content) return 'unchanged'
  await writeFile(file, content)
  return existing === undefined ? 'created' : 'updated'
}

/**
 * 使用者的启动文件：已经引用了 ~/.ruleorc 就不动，否则在末尾追加（不整个重写：写到一半失败时原来的内容还在）。
 * 写不了（home-manager 这类把它链接到只读目录的）时让人自己加
 */
async function appendOnce(file: string): Promise<Change> {
  const existing = await readOptional(file)
  if (existing?.includes('.ruleorc') === true) return 'unchanged'
  const separator = separatorAfter(existing)
  try {
    await appendFile(file, `${separator}${SOURCE_LINES}`)
  } catch (error) {
    if (!READ_ONLY.has((error as NodeJS.ErrnoException).code ?? '')) throw error
    throw new UsageError(
      `把下面两行加进 ${file}（或生成它的配置里）：ruleo 没有权限写这个文件，~/.ruleorc 已经写好了。\n\n${SOURCE_LINES.trimEnd()}`,
      { code: 'COMPLETION_STARTUP_READONLY', cause: error },
    )
  }
  return existing === undefined ? 'created' : 'updated'
}

/** 和原来的内容之间空一行；空文件、新文件不空 */
function separatorAfter(existing: string | undefined): string {
  if (existing === undefined || existing === '') return ''
  return existing.endsWith('\n') ? '\n' : '\n\n'
}

async function readOptional(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

function describe({ role, path: file, change }: Written, home: string): string {
  const shown = tilde(file, home)
  if (role === 'script') {
    return {
      created: `写入了 ${shown}`,
      updated: `更新了 ${shown}`,
      unchanged: `${shown} 已经是最新的`,
    }[change]
  }
  return {
    created: `新建了 ${shown}，引用 ~/.ruleorc`,
    updated: `在 ${shown} 末尾加了一行，引用 ~/.ruleorc`,
    unchanged: `${shown} 里已经引用了 ~/.ruleorc`,
  }[change]
}

function tilde(file: string, home: string): string {
  const relative = path.relative(home, file)
  return relative.startsWith('..') || path.isAbsolute(relative) ? file : `~/${relative}`
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value
}

/** 只支持 zsh、bash、fish，不管 Windows 的 `.cmd` */
function isRuleoOnPath(variable = ''): boolean {
  return variable
    .split(path.delimiter)
    .some((directory) => directory !== '' && isExecutable(path.join(directory, 'ruleo')))
}

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}
