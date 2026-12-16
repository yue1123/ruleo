/** 假终端：一对流，驱动选择列表、确认这类提问，不起进程。真终端里的样子用伪终端测（test/run/process.test.ts） */

import { PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'

import type { Terminal } from '../src/index.ts'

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

/** 隔几毫秒看一次，直到成立 */
export async function waitUntil(isReady: () => boolean): Promise<void> {
  while (!isReady()) {
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
  }
}
