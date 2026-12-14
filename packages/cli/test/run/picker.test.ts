/**
 * 选择列表：用一对假的终端流驱动按键，看选中了什么、结束后终端有没有交还。
 * 真终端里的样子（Ctrl+C、stty 前后一致、脚本接着读终端）在 test/run/process.test.ts 里用伪终端测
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

/** 假终端：记下 raw mode 的切换和写出的内容 */
function fakeTerminal(columns: number) {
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
  const output = Object.assign(writable, { isTTY: true, columns, rows: 30 })
  const terminal = { input, output } as unknown as Terminal
  /** 写出的文字，去掉颜色和光标移动 */
  const text = (): string => stripVTControlCharacters(written)
  return { terminal, input, rawModes, text }
}

/** 一个按键一个 tick：分开写更像真人 */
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

async function open(query = '', columns = 100, signal = new AbortController().signal) {
  const fake = fakeTerminal(columns)
  const picked = pickScript(ENTRIES, {
    terminal: fake.terminal,
    query,
    currentPackage: undefined,
    signal,
  })
  // clack 是动态 import 的：等它画出第一帧再按键
  while (!fake.text().includes('运行哪个脚本'))
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
  return { ...fake, picked }
}

describe('按键', () => {
  it('输入搜索，↓ ↑ 移动，回车选中', async () => {
    const { input, picked } = await open()
    await press(input, ...'cli t', DOWN, DOWN, UP, ENTER)
    // cli t：@ruleo/cli typecheck、@ruleo/cli test、my-cli typecheck……
    expect(idOf(await picked)).toBe('@ruleo/cli test')
  })

  it('改了搜索词，焦点回到最匹配的那个', async () => {
    // 打开时焦点在 my-cli prepare 上，它也匹配 cli
    const first = await open()
    await press(first.input, ...'cli', ENTER)
    expect(idOf(await first.picked)).toBe('@ruleo/cli build')

    // cli：build、prepack、typecheck、lint:fix、test；移到 test 上，它也匹配 cli t
    const moved = await open()
    await press(moved.input, ...'cli', DOWN, DOWN, DOWN, DOWN, ...' t', ENTER)
    expect(idOf(await moved.picked)).toBe('@ruleo/cli typecheck')
  })

  it('预先填好的词可以用 Backspace 删掉再输入', async () => {
    const { input, picked } = await open('vue')
    await press(input, BACKSPACE, BACKSPACE, BACKSPACE, ...'frm tst', ENTER)
    expect(idOf(await picked)).toBe('@ruleo/frame test')
  })

  it('预先填好的词直接回车：选中最匹配的', async () => {
    const { input, picked } = await open('frame test')
    await press(input, ENTER)
    expect(idOf(await picked)).toBe('@ruleo/frame test')
  })

  it('没有匹配时回车不结束，删掉多余的字以后照常选中', async () => {
    const { input, picked, text } = await open('cli zz')
    let isSettled = false
    void picked.then(() => {
      isSettled = true
    })
    await press(input, ENTER)
    expect(text()).toContain('没有匹配的脚本')
    expect(isSettled).toBe(false)
    await press(input, BACKSPACE, BACKSPACE, BACKSPACE, ENTER)
    expect(idOf(await picked)).toBe('@ruleo/cli build')
  })

  it.each([
    ['Ctrl+C', '\u{3}'],
    ['Esc', '\u{1B}'],
  ])('%s 取消：关掉 raw mode、暂停输入、不再监听按键', async (_, key) => {
    const { input, picked, rawModes } = await open('dev')
    await press(input, key)
    expect(await picked).toBeUndefined()
    expect(rawModes.at(0)).toBe(true)
    expect(rawModes.at(-1)).toBe(false)
    expect(input.isPaused()).toBe(true)
    expect(input.listenerCount('keypress')).toBe(0)
  })

  it('选中后同样交还终端：脚本才能接着读', async () => {
    const { input, picked, rawModes } = await open('frame test')
    await press(input, ENTER)
    await picked
    expect(rawModes.at(-1)).toBe(false)
    expect(input.isPaused()).toBe(true)
    expect(input.listenerCount('keypress')).toBe(0)
  })

  it('进程被终止（signal）时取消', async () => {
    const controller = new AbortController()
    const { picked, rawModes } = await open('', 100, controller.signal)
    controller.abort()
    expect(await picked).toBeUndefined()
    expect(rawModes.at(-1)).toBe(false)
  })
})

it('每行是包名、脚本名和命令原文，命令放不下时截断到终端宽度、补 …', async () => {
  const { input, picked, text } = await open('lint:fix cli', 60)
  const row = text()
    .split('\n')
    .find((line) => line.includes('lint:fix') && line.includes('@ruleo/cli'))
  expect(row).toMatch(/@ruleo\/cli +lint:fix +oxlint .*…$/u)
  expect(row).toHaveLength(59)
  await press(input, '\u{3}')
  await picked
})
