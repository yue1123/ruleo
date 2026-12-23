/**
 * 这次该由哪一份 ruleo 执行：全局安装的 ruleo 在装了 ruleo 的项目里，把命令交给项目里的那一份
 * （nuxi 的做法），项目锁定的版本才是团队和 CI 用的版本，也读得懂项目的 ruleo.config.ts 和插件。
 * 项目里的比全局的旧也照样交；只有项目里的那份还没有这条内置命令时用全局的（nuxi 的 supportsCommand）。
 *
 * bin.ts 在加载进程外壳和内核之前调用，所以这里只用 node: 的模块、只做同步的文件读取，
 * 不读 process：要用的由 bin.ts 传进来。不交时说明原因，`--debug` 时打出来。
 */

import path from 'node:path'
import { existsSync, readFileSync, realpathSync } from 'node:fs'

/** 设了（非空、不是 0 / false）就用正在运行的这一份，不交给项目里的 */
const USE_GLOBAL_VARIABLE = 'RULEO_USE_GLOBAL'
/**
 * 交过去时记在 globalThis 上，值是交出去的那一份的包目录：被交过去的那份看到它就不再往下交，防止来回交。
 * 交是在同一个进程里 import，所以记在进程里就够了，不用环境变量：子进程（另一个项目里的 ruleo）继承不到
 */
export const DELEGATED_FROM = Symbol.for('ruleo.delegatedFrom')

/**
 * 管的是全局安装本身的命令，不交：项目里的 ruleo 只会让你去改 package.json，
 * 而全局的太旧、读不懂项目时正要靠它升级。包括别名（`up`）。
 * 和 self-update 插件的声明对得上（test/launch.test.ts 守着）；这里不能从注册表认，内核还没加载
 */
export const OWN_INSTALL_COMMANDS: readonly string[] = ['self-update', 'up', 'changelog']

export interface LaunchInput {
  argv: string[]
  env: Readonly<Record<string, string | undefined>>
  /** globalThis 上的 DELEGATED_FROM：已经由哪一份交过来 */
  delegatedFrom: unknown
  /** 当前目录已经被删除时是 undefined：不交，由内核报错 */
  cwd: string | undefined
  /** 正在运行的入口（src/bin.ts 或 dist/bin.mjs） */
  entry: string
}

interface Package {
  directory: string
  name: string
  version: string
  /** ruleo 的入口 */
  entry: string | undefined
  /**
   * 内置命令的名字和别名，来自 package.json 的 `ruleoCommands`（和注册的内置插件对得上，test/launch.test.ts 守着）。
   * 放在 package.json 里：这里本来就要读它，不多读文件，也不用加载内核；发布的包里一定有它。
   * 没有这个字段的旧版本是 undefined：认不出它有哪些命令
   */
  commands: readonly string[] | undefined
}

export type Launch =
  | { delegate: true; target: Package & { entry: string }; current: Package }
  | { delegate: false; reason: string; current: Package | undefined }

/** 环境变量算不算打开，和 core/io.ts 的 isEnabled 一样：这里不能引用内核 */
export function isEnabled(value: string | undefined): boolean {
  return value !== undefined && !['', '0', 'false'].includes(value.toLowerCase())
}

export function decideLaunch({ argv, env, delegatedFrom, cwd, entry }: LaunchInput): Launch {
  // 入口是 src/bin.ts 或 dist/bin.mjs，上两级是包目录
  const directory = path.dirname(path.dirname(realpath(entry)))
  const current = readPackage(directory)
  const keep = (reason: string): Launch => ({ delegate: false, reason, current })
  if (current === undefined) return keep('读不到正在运行的这份的 package.json')
  if (typeof delegatedFrom === 'string') {
    return keep(`已经由 ${delegatedFrom} 交过来，不再往下交`)
  }
  if (isEnabled(env[USE_GLOBAL_VARIABLE])) return keep(`设了 ${USE_GLOBAL_VARIABLE}`)
  const command = commandName(argv)
  if (command !== undefined && OWN_INSTALL_COMMANDS.includes(command)) {
    return keep(`${command} 管的是正在运行的这份自己`)
  }
  if (cwd === undefined) return keep('当前目录不存在')
  const installed = findInstalled(current.name, cwd)
  if (installed === undefined) return keep('项目里没有装')
  if (installed === current.directory) return keep('项目里装的就是这一份')
  const target = readPackage(installed)
  if (target?.entry === undefined) {
    return keep(`项目里的 ${installed} 装得不完整，找不到 ruleo 的入口`)
  }
  // 全局这份的内置命令、项目那份太旧还没有：交过去只会报找不到命令。团队插件的命令、__complete 照旧交：
  // 它们不在清单里，由项目那份按 ruleo.config.ts 认；没有清单的旧版本判断不了，也照旧交
  if (
    command !== undefined &&
    current.commands?.includes(command) === true &&
    target.commands !== undefined &&
    !target.commands.includes(command)
  ) {
    return keep(`项目里的 ruleo ${target.version}（${installed}）没有 ${command} 这条命令`)
  }
  return { delegate: true, target: { ...target, entry: target.entry }, current }
}

/**
 * 提示里让人运行的 ruleo 怎么写：正在运行的这份就装在当前项目里（包括全局的那份交过来的）时是 `pnpm ruleo`，
 * 只有全局安装时是 `ruleo`：那时 `pnpm ruleo` 会报找不到命令
 */
export function commandFor(
  { delegatedFrom, cwd }: Pick<LaunchInput, 'cwd' | 'delegatedFrom'>,
  current: Package | undefined,
): string {
  const isInProject =
    typeof delegatedFrom === 'string' ||
    (current !== undefined &&
      cwd !== undefined &&
      findInstalled(current.name, cwd) === current.directory)
  return isInProject ? 'pnpm ruleo' : 'ruleo'
}

/** `--debug` 时 bin.ts 打的一行 */
export function describeLaunch(launch: Launch): string {
  const name = (ruleo: Package): string => `${ruleo.version}（${ruleo.directory}）`
  if (launch.delegate) {
    return `[ruleo] 用项目里装的 ruleo ${name(launch.target)}，不用正在运行的 ${name(launch.current)}\n`
  }
  const current = launch.current === undefined ? '' : ` ${name(launch.current)}`
  return `[ruleo] 用正在运行的 ruleo${current}：${launch.reason}\n`
}

/**
 * 命令名：全局参数之后的第一个词。全局参数都不带值，所以跳过开头以 - 开头的词就行；
 * 写错的参数（命令名前面只认全局参数）交给内核报错，这里不管
 */
function commandName(argv: string[]): string | undefined {
  return argv.find((word) => !word.startsWith('-'))
}

/** 从 cwd 往上找 node_modules 里的这个包，和 Node 解析 ruleo.config.ts 里的 import 是同一个顺序；返回真实路径 */
function findInstalled(name: string, cwd: string): string | undefined {
  for (let directory = cwd; ; directory = path.dirname(directory)) {
    // exports 里没有 ./package.json，不能用 require.resolve 找：直接看目录
    const candidate = path.join(directory, 'node_modules', name)
    if (existsSync(path.join(candidate, 'package.json'))) return realpath(candidate)
    if (directory === path.dirname(directory)) return undefined
  }
}

function readPackage(directory: string): Package | undefined {
  try {
    const { name, version, bin, ruleoCommands } = JSON.parse(
      readFileSync(path.join(directory, 'package.json'), 'utf8'),
    ) as { name?: unknown; version?: unknown; bin?: unknown; ruleoCommands?: unknown }
    if (typeof name !== 'string' || typeof version !== 'string') return undefined
    const commands =
      Array.isArray(ruleoCommands) && ruleoCommands.every((each) => typeof each === 'string')
        ? (ruleoCommands as string[])
        : undefined
    return { directory, name, version, entry: binEntry(directory, bin), commands }
  } catch {
    return undefined
  }
}

/** package.json 里 `bin.ruleo` 指向的文件：仓库里是 src/bin.ts，发布以后是 dist/bin.mjs。文件不在时是 undefined */
function binEntry(directory: string, bin: unknown): string | undefined {
  const relative = typeof bin === 'object' && bin !== null && 'ruleo' in bin ? bin.ruleo : undefined
  if (typeof relative !== 'string') return undefined
  const entry = path.join(directory, relative)
  return existsSync(entry) ? entry : undefined
}

function realpath(file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return file
  }
}
