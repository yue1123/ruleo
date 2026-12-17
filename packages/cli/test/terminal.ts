/** 假终端：一对流，驱动选择列表、确认这类提问，不起进程。真终端里的样子用伪终端测（test/run/process.test.ts） */

import { PassThrough } from 'node:stream'
import { spawnSync } from 'node:child_process'
import { stripVTControlCharacters } from 'node:util'

import type { Terminal } from '../src/index.ts'

import { AGENT_VARIABLES } from '../src/core/io.ts'

/** 记下 raw mode 的切换和写出的内容 */
export function fakeTerminal(columns: number) {
  const rawModes: boolean[] = []
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode(isRaw: boolean) {
      rawModes.push(isRaw)
      return input
    },
  })
  const output = Object.assign(new PassThrough(), { isTTY: true, columns, rows: 40 })
  let written = ''
  output.setEncoding('utf8').on('data', (chunk: string) => {
    written += chunk
  })
  const terminal = { input, output } as unknown as Terminal
  /** 写出的文字，去掉颜色和光标移动 */
  const text = (): string => stripVTControlCharacters(written)
  return { terminal, input, rawModes, text, raw: () => written }
}

/** 一个按键一个 tick：分开写更像真人 */
export async function press(input: PassThrough, ...keys: string[]): Promise<void> {
  for (const key of keys) {
    input.write(key)
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }
}

/** 按键 */
export const KEYS = { enter: '\r', escape: '\u{1B}', down: '\u{1B}[B', space: ' ', ctrlD: '\u{4}' }

/**
 * 在假终端里运行 `start` 起的命令：每一步等画面里出现 `until`（或命令已经结束）再按下 `keys`。
 * 返回命令的结果和画面上的全部文字
 */
export async function inFakeTerminal<Result extends object>(
  start: (terminal: Terminal) => Promise<Result>,
  steps: readonly { until: string; keys: readonly string[] }[],
): Promise<Result & { screen: string }> {
  const { terminal, input, text } = fakeTerminal(100)
  const running = start(terminal)
  const state = { isDone: false }
  void running.finally(() => {
    state.isDone = true
  })
  for (const { until, keys } of steps) {
    await waitUntil(() => text().includes(until) || state.isDone)
    await press(input, ...keys)
  }
  return { ...(await running), screen: text() }
}

/** 这台机器上有没有这个命令。`cwd` 默认是当前目录：yarn 经 corepack 运行，在本仓库里会被 packageManager 拒绝 */
export function isInstalled(command: string, cwd?: string): boolean {
  return spawnSync(command, ['--version'], { cwd, stdio: 'ignore' }).status === 0
}

/** 伪终端用 python3 的 pty，没有 python3 的机器上跳过那些用例 */
export const hasPython = isInstalled('python3')

const PTY = 'import os, pty, sys; sys.exit(os.waitstatus_to_exitcode(pty.spawn(sys.argv[1:])))'

/** 在伪终端里运行 `argv` 的命令行：被运行的程序以为自己接着终端，输出照常从管道出来 */
export function inTerminal(argv: string[]): string[] {
  return ['python3', '-I', '-c', PTY, ...argv]
}

/** 像人在自己的终端里一样的环境变量：去掉 CI、agent 的标记，和外层 pnpm 设的 npm_*、INIT_CWD */
export function humanEnvironment(): Record<string, string | undefined> {
  const excluded = new Set<string>(['CI', 'INIT_CWD', ...AGENT_VARIABLES])
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('npm_') && !excluded.has(name)),
  )
}

/** 隔几毫秒看一次，直到成立 */
export async function waitUntil(isReady: () => boolean): Promise<void> {
  while (!isReady()) {
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
  }
}

/**
 * 把写到终端的内容还原成屏幕上看到的样子，每行一项，去掉颜色和行尾的空格。
 * 只认运行中的显示用到的控制序列，遇到别的直接报错，免得还原错了还以为对。
 */
export function screenOf(written: string): string[] {
  const lines: string[][] = [[]]
  const cursor = { row: 0, column: 0, saved: { row: 0, column: 0 } }
  const tokens = written.matchAll(
    /\u{1B}(?:\[(?<count>[\d;]*)(?<final>[A-Za-z])|(?<save>[78]))|./gsu,
  )
  for (const { 0: token, groups } of tokens) {
    const { count, final, save } = groups ?? {}
    if (final === 'm') continue
    if (final === 'A') cursor.row = Math.max(0, cursor.row - Number(count))
    else if (final === 'J') {
      lines.length = cursor.row + 1
      lines[cursor.row]!.length = cursor.column
    } else if (save === '7') cursor.saved = { row: cursor.row, column: cursor.column }
    else if (save === '8') Object.assign(cursor, cursor.saved)
    else if (token.startsWith('\u{1B}'))
      throw new Error(`不认识的控制序列：${JSON.stringify(token)}`)
    else if (token === '\r') cursor.column = 0
    else if (token === '\n') {
      cursor.row += 1
      cursor.column = 0
      lines[cursor.row] ??= []
    } else {
      lines[cursor.row]![cursor.column] = token
      cursor.column += 1
    }
  }
  // 跳着写过的格子是 undefined
  return lines.map((line) =>
    Array.from(line, (cell: string | undefined = ' ') => cell)
      .join('')
      .trimEnd(),
  )
}
