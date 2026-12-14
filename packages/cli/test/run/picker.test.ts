/**
 * 选择列表：用一对假的终端流驱动按键，看选中了什么、画了什么、结束后终端有没有还原。
 * 真终端里的样子（raw mode、Ctrl+C、stty 前后一致）在 test/process.test.ts 里用伪终端测
 */

import { it, expect, describe } from 'vitest'
import { Writable, PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'

import type { Terminal } from '../../src/index.ts'
import type { ScriptEntry } from '../../src/plugins/run/search.ts'

import { ENTRIES } from './workspace-scripts.ts'
import { pickScript } from '../../src/plugins/run/picker.ts'

const UP = '\u{1B}[A'
const DOWN = '\u{1B}[B'
const ENTER = '\r'
const BACKSPACE = '\u{7F}'

/** 假终端：记下 raw mode 的切换和写出的内容，宽度可以改 */
function fakeTerminal(columns = 100) {
  const rawModes: boolean[] = []
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode(isRaw: boolean) {
      rawModes.push(isRaw)
      return input
    },
  })
  let written = ''
  const writable = new Writable({
    write(chunk: Buffer, _, callback) {
      written += chunk.toString()
      callback()
    },
  })
  const output = Object.assign(writable, { isTTY: true, columns })
  const terminal = { input, output } as unknown as Terminal
  /** 最后画出的一帧，去掉颜色和光标移动 */
  const screen = (): string[] => {
    const frames = written.split('\r\u{1B}[J').filter((frame) => frame !== '')
    // 每帧最后把光标移回第一行，留下一个 \r
    return stripVTControlCharacters(frames.at(-1) ?? '')
      .replace(/\r$/u, '')
      .split('\n')
  }
  return { terminal, input, output, rawModes, written: () => written, screen }
}

/** 一个按键一个 tick：readline 按块解析，粘在一起的方向键也认，但分开写更像真人 */
async function press(input: PassThrough, ...keys: string[]): Promise<void> {
  for (const key of keys) {
    input.write(key)
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }
}

function idOf(entry: ScriptEntry | undefined): string | undefined {
  return entry === undefined ? undefined : `${entry.package.name} ${entry.script}`
}

function open(query = '', columns = 100, signal = new AbortController().signal) {
  const fake = fakeTerminal(columns)
  const picked = pickScript(ENTRIES, {
    terminal: fake.terminal,
    query,
    currentPackage: undefined,
    signal,
  })
  return { ...fake, picked }
}

describe('按键', () => {
  it('输入搜索，↓ 和 Ctrl+N 往下、↑ 和 Ctrl+P 往上，回车选中', async () => {
    const { input, picked } = open()
    await press(input, ...'cli t', DOWN, '\u{E}', UP, '\u{10}', DOWN, ENTER)
    // cli t：@ruleo/cli typecheck、@ruleo/cli test、my-cli typecheck……
    expect(idOf(await picked)).toBe('@ruleo/cli test')
  })

  it('预先填好的词可以用 Backspace 删掉再输入', async () => {
    const { input, picked } = open('vue')
    await press(input, BACKSPACE, BACKSPACE, BACKSPACE, ...'frm tst', ENTER)
    expect(idOf(await picked)).toBe('@ruleo/frame test')
  })

  it('没有匹配时回车不做事，删掉多余的字以后照常选中', async () => {
    const { input, picked, screen } = open('cli zz')
    await press(input, ENTER)
    expect(screen().at(-1)).toMatch(/^ {2}0\/89 /u)
    await press(input, BACKSPACE, BACKSPACE, BACKSPACE, ENTER)
    expect(idOf(await picked)).toBe('@ruleo/cli build')
  })

  it.each([
    ['Ctrl+C', '\u{3}'],
    ['Esc', '\u{1B}'],
  ])('%s 取消：raw mode 关掉、清掉画出的行、输入暂停', async (_, key) => {
    const { input, picked, rawModes, written } = open('dev')
    await press(input, key)
    expect(await picked).toBeUndefined()
    expect(rawModes).toEqual([true, false])
    expect(written().endsWith('\r\u{1B}[J')).toBe(true)
    expect(input.isPaused()).toBe(true)
    expect(input.listenerCount('keypress')).toBe(0)
  })

  it('进程被终止（signal）时取消', async () => {
    const controller = new AbortController()
    const { picked, rawModes } = open('', 100, controller.signal)
    controller.abort()
    expect(await picked).toBeUndefined()
    expect(rawModes).toEqual([true, false])
  })
})

describe('画面', () => {
  it('最多 10 行，光标移出窗口时滚动；最后一行是匹配数/总数', async () => {
    const { input, picked, screen } = open()
    expect(screen()).toHaveLength(12)
    expect(screen()[1]).toMatch(/^❯ my-cli +prepare +lefthook install$/u)
    expect(screen()[11]).toMatch(/^ {2}89\/89 {2}↑↓ 选择，回车运行，Esc 取消$/u)

    await press(input, ...Array.from({ length: 11 }, () => DOWN))
    const rows = screen().slice(1, 11)
    expect(rows.at(-1)).toMatch(/^❯ /u)
    expect(rows[0]).not.toMatch(/prepare/u)
    await press(input, '\u{3}')
    await picked
  })

  it('按显示宽度截断到终端宽度（中文占两列），截掉的地方补 …', async () => {
    const { input, picked, screen } = open('lint:fix cli', 60)
    const [header = '', first = ''] = screen()
    expect(header).toBe('? 运行哪个脚本 › lint:fix cli')
    expect(first).toMatch(/^❯ @ruleo\/cli {17}lint:fix {10}oxlint --fix…$/u)
    expect(first).toHaveLength(59)
    await press(input, '\u{3}')
    await picked
  })

  it('终端宽度变了就重画', async () => {
    const { input, output, picked, screen } = open('lint:fix cli', 60)
    output.columns = 40
    output.emit('resize')
    expect(screen()[1]).toHaveLength(39)
    await press(input, '\u{3}')
    await picked
  })
})
