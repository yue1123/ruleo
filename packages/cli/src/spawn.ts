/**
 * 起子进程时进程外壳 shell.ts（把终端交给子进程）和 testing.ts（测试里用管道）共用的两件事：
 *
 * - Windows 上起 `pnpm` 这类命令。pnpm 在 Windows 上是 `pnpm.cmd`：Node 不经 shell 起不了 .cmd（报 EINVAL），
 *   写成 `spawn('pnpm')` 又找不到（报 ENOENT）。照 cross-spawn 的做法：先按 PATH 和 PATHEXT 找到命令，
 *   找不到报 ENOENT（和别的平台一样，调用方据此提示安装）；是 .exe / .com 就直接起，
 *   是 .cmd / .bat 就交给 `cmd.exe /d /s /c "…"`，每个词按 cmd.exe 的规矩转义
 * - 子进程的退出码：被信号结束时和 shell 一样记成 128 + 信号编号
 */

import path from 'node:path'
import { constants } from 'node:os'
import { existsSync } from 'node:fs'

export interface SpawnTarget {
  command: string
  parameters: string[]
  /** 交给 cmd.exe 时为 true：参数已经转义好，Node 不要再加引号 */
  windowsVerbatimArguments: boolean
}

type Environment = Readonly<Record<string, string | undefined>>

/** cmd.exe 里有特殊含义的字符，前面加 ^ 转义 */
const META_CHARACTERS = /([ !"%&()*,;<>?[\]^`|])/gu

/** 怎么起这个命令：不是 Windows 时原样起 */
export function spawnTarget(
  command: string,
  parameters: string[],
  { platform, environment }: { platform: NodeJS.Platform; environment: Environment },
): SpawnTarget {
  return platform === 'win32'
    ? windowsTarget(command, parameters, environment)
    : { command, parameters, windowsVerbatimArguments: false }
}

/** 子进程退出时 close 事件给的 code、signal 换成退出码 */
export function childExitCode(code: number | null, signal: NodeJS.Signals | null): number {
  return code ?? 128 + (signal === null ? 0 : constants.signals[signal])
}

export function windowsTarget(
  command: string,
  parameters: string[],
  environment: Environment,
  isFile: (file: string) => boolean = existsSync,
): SpawnTarget {
  const found = locate(command, environment, isFile)
  if (found === undefined) {
    throw Object.assign(new Error(`spawn ${command} ENOENT`), {
      code: 'ENOENT',
      errno: -4058,
      syscall: `spawn ${command}`,
      path: command,
    })
  }
  if (/\.(?:exe|com)$/iu.test(found)) {
    return { command: found, parameters, windowsVerbatimArguments: false }
  }
  // .cmd 会被 cmd.exe 再解析一遍：参数里的特殊字符要转义两次
  const line = [escapeCommand(found), ...parameters.map((word) => escapeArgument(word))].join(' ')
  return {
    command: readEnvironment(environment, 'ComSpec') ?? 'cmd.exe',
    parameters: ['/d', '/s', '/c', `"${line}"`],
    windowsVerbatimArguments: true,
  }
}

/** 按 PATH 和 PATHEXT 找命令；写了路径或可执行的扩展名的按写的找 */
function locate(
  command: string,
  environment: Environment,
  isFile: (file: string) => boolean,
): string | undefined {
  const extensions = (readEnvironment(environment, 'PATHEXT') ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter((extension) => extension !== '')
  const written = path.win32.extname(command).toUpperCase()
  const candidates = extensions.map((extension) => command + extension)
  // 名字里的点不一定是扩展名（python3.11）：不是可执行的扩展名时也补上再找
  const names = extensions.some((extension) => extension.toUpperCase() === written)
    ? [command]
    : written === ''
      ? candidates
      : [...candidates, command]
  const directories = /[/\\]/u.test(command)
    ? ['']
    : (readEnvironment(environment, 'PATH') ?? '')
        .split(';')
        // PATH 里的目录可以写成 "C:\Program Files\x"，引号不是路径的一部分
        .map((directory) => directory.replace(/^"(?<inner>.*)"$/u, '$<inner>'))
        .filter((directory) => directory !== '')
  for (const directory of directories) {
    for (const name of names) {
      const file = directory === '' ? name : path.win32.join(directory, name)
      if (isFile(file)) return file
    }
  }
  return undefined
}

/** Windows 的环境变量名不分大小写（Path、PATH 都有人写） */
function readEnvironment(environment: Environment, name: string): string | undefined {
  const key = Object.keys(environment).find(
    (candidate) => candidate.toUpperCase() === name.toUpperCase(),
  )
  return key === undefined ? undefined : environment[key]
}

function escapeCommand(file: string): string {
  return path.win32.normalize(file).replaceAll(META_CHARACTERS, '^$1')
}

/**
 * 先按 Windows 程序解析命令行的规矩加引号（引号前的反斜杠加倍、引号写成 \"），
 * 再给 cmd.exe 转义两次：一次给外层的 cmd.exe，一次给 .cmd 里再起的那一层
 */
function escapeArgument(word: string): string {
  const quoted = `"${word.replaceAll(/(\\*)"/gu, String.raw`$1$1\"`).replace(/(\\*)$/u, '$1$1')}"`
  return quoted.replaceAll(META_CHARACTERS, '^$1').replaceAll(META_CHARACTERS, '^$1')
}
