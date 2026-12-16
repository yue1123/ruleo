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

/** 伪终端用 python3 的 pty，没有 python3 的机器上跳过那些用例 */
export const hasPython = spawnSync('python3', ['--version']).status === 0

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
