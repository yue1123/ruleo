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
const LEFT = '\u{1B}[D'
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
  return { terminal, input, rawModes, text, raw: () => written }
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

async function open(
  query = '',
  columns = 100,
  signal = new AbortController().signal,
  isColored = true,
) {
  const fake = fakeTerminal(columns)
  const picked = pickScript(ENTRIES, {
    terminal: fake.terminal,
    query,
    color: isColored,
    currentPackage: undefined,
    signal,
  })
  // clack 是动态 import 的：等它画出第一帧（最后一行是按键提示）再按键
  while (!fake.text().includes('esc exit'))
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
    expect(text()).toContain('no matching script')
    expect(isSettled).toBe(false)
    await press(input, BACKSPACE, BACKSPACE, BACKSPACE, ENTER)
    expect(idOf(await picked)).toBe('@ruleo/cli build')
  })

  it.each([
    ['Ctrl+C', 'dev', '\u{3}'],
    ['Esc', 'dev', '\u{1B}'],
    ['搜索框空着时 Ctrl+D', '', '\u{4}'],
  ])('%s 取消：关掉 raw mode、暂停输入、不再监听按键', async (_, query, key) => {
    const { input, picked, rawModes } = await open(query)
    await press(input, key)
    expect(await picked).toBeUndefined()
    expect(rawModes.at(0)).toBe(true)
    expect(rawModes.at(-1)).toBe(false)
    expect(input.isPaused()).toBe(true)
    expect(input.listenerCount('keypress')).toBe(0)
  })

  it.each([
    ['Ctrl+C', '', '\u{3}'],
    ['Esc', '', '\u{1B}'],
    ['打了字再 Esc', 'cli', '\u{1B}'],
    ['Ctrl+D', '', '\u{4}'],
  ])('%s 取消后终端上什么都不留，光标回到运行前的位置', async (_, query, key) => {
    const { input, picked, raw } = await open(query)
    await press(input, key)
    await picked
    expect(screen(raw())).toEqual({ lines: [], row: 0 })
  })

  it('选中后同样交还终端：脚本才能接着读', async () => {
    const { input, picked, rawModes } = await open('frame test')
    await press(input, ENTER)
    await picked
    expect(rawModes.at(-1)).toBe(false)
    expect(input.isPaused()).toBe(true)
    expect(input.listenerCount('keypress')).toBe(0)
  })

  it('搜索框里有字时 Ctrl+D 和 shell 里一样删掉光标后面的字，不取消', async () => {
    const { input, picked } = await open('frame testx')
    await press(input, LEFT, '\u{4}', ENTER)
    expect(idOf(await picked)).toBe('@ruleo/frame test')
  })

  it('进程被终止（signal）时取消，终端上同样什么都不留', async () => {
    const controller = new AbortController()
    const { input, picked, rawModes, raw } = await open('', 100, controller.signal)
    controller.abort()
    expect(await picked).toBeUndefined()
    expect(rawModes.at(-1)).toBe(false)
    expect(input.listenerCount('keypress')).toBe(0)
    expect(screen(raw())).toEqual({ lines: [], row: 0 })
  })
})

/**
 * 把输出放到一块屏幕上，得到剩下的非空行和光标所在的行。只认 clack 和本插件用到的控制码：
 * 回车、换行、光标上下左移（`ESC [ n A/B/D`）、清到屏幕末尾（`ESC [ J`），其余控制码忽略
 */
function screen(output: string): { lines: string[]; row: number } {
  const state: Screen = { lines: [], row: 0, column: 0 }
  for (const [token, count = '', command] of output.matchAll(
    /\u{1B}\[\??(\d*)([A-Za-z])|[^\u{1B}]/gu,
  )) {
    // 控制码按字母分，其余按字符本身：普通字符 A 和 ESC [ A 不会混
    apply(state, command === undefined ? token : `ESC ${command}`, count === '' ? 1 : Number(count))
  }
  return { lines: state.lines.filter((line) => line.trim() !== ''), row: state.row }
}

interface Screen {
  lines: string[]
  row: number
  column: number
}

function apply(state: Screen, key: string, steps: number): void {
  switch (key) {
    case '\r': {
      state.column = 0
      return
    }
    case '\n': {
      state.row += 1
      state.column = 0
      return
    }
    case 'ESC A': {
      state.row = Math.max(state.row - steps, 0)
      return
    }
    case 'ESC B': {
      state.row += steps
      return
    }
    case 'ESC D': {
      state.column = Math.max(state.column - steps, 0)
      return
    }
    case 'ESC J': {
      state.lines.splice(state.row, Infinity, (state.lines[state.row] ?? '').slice(0, state.column))
      return
    }
    default: {
      if (key.startsWith('ESC ')) return
      const line = (state.lines[state.row] ?? '').padEnd(state.column)
      state.lines[state.row] = line.slice(0, state.column) + key + line.slice(state.column + 1)
      state.column += 1
    }
  }
}

/** 最后一帧里列表的行（竖线开头） */
function rows(text: string): string[] {
  const frames = text.split('❯')
  return (frames.at(-1) ?? '').split('\n').filter((line) => /^[│┃]/u.test(line))
}

describe('画面', () => {
  it('按包分组：包名只写在每组第一行，组按组里最匹配的排', async () => {
    const { input, picked, text } = await open('lint:fix')
    const lines = rows(text())
    const named = lines.filter((line) => line.includes('●'))
    expect(named.length).toBeGreaterThan(1)
    // 每个有包名的行后面，跟着的都是同一个包的 lint:fix
    expect(lines.every((line) => line.includes('lint:fix'))).toBe(true)
    expect(lines.length).toBe(named.length)
    await press(input, '\u{3}')
    await picked
  })

  it('只有焦点行显示命令原文，放不下时截断到终端宽度、补 …', async () => {
    const { input, picked, text } = await open('lint:fix cli', 60)
    const [focused, ...others] = rows(text())
    expect(focused).toMatch(/^┃ ● {2}cli +lint:fix {4}oxlint .*…$/u)
    expect(focused).toHaveLength(59)
    expect(others.every((line) => !line.includes('oxlint'))).toBe(true)
    await press(input, '\u{3}')
    await picked
  })

  it('终端放不下包名和脚本名时截断它们：一个脚本还是一行，不折行', async () => {
    const owner = { name: 'a-rather-long-package-name', dir: 'web', path: '/r/web', isRoot: false }
    const long: ScriptEntry[] = [
      { package: owner, script: 'build:production', command: 'vite build', description: '打包' },
      { package: owner, script: 'dev', command: 'vite', description: '启动开发服务器' },
    ]
    const frame = async (columns: number): Promise<string[]> => {
      const fake = fakeTerminal(columns)
      const picked = pickScript(long, {
        terminal: fake.terminal,
        query: '',
        color: true,
        currentPackage: owner.name,
        signal: new AbortController().signal,
      })
      while (!fake.text().includes('⏎'))
        await new Promise((resolve) => {
          setTimeout(resolve, 5)
        })
      await press(fake.input, '\u{3}')
      await picked
      return fake.text().split('\n')
    }
    const rowsOf = (lines: string[]): string[] =>
      lines.filter((line) => /^[│┃]/u.test(line)).map((line) => line.trimEnd())
    const narrow = await frame(40)
    expect(rowsOf(narrow)).toEqual([
      '┃ ◉  a-rather-l… cwd   build:production',
      '│                      dev',
    ])
    // 再窄也不报错
    const tiny = await frame(6)
    expect(tiny.some((line) => line.startsWith('┃'))).toBe(true)
  })

  it('← 以后光标画在要插入字的位置上', async () => {
    const { input, picked, raw } = await open('cli')
    await press(input, LEFT)
    expect(raw()).toContain('cl\u{1B}[7mi\u{1B}[27m')
    await press(input, '\u{3}')
    await picked
  })

  it('搜索框右边是匹配数', async () => {
    const { input, picked, text } = await open()
    expect(text()).toMatch(new RegExp(`${ENTRIES.length} scripts`, 'u'))
    await press(input, ...'frame')
    expect(text()).toMatch(new RegExp(String.raw`\d+ / ${ENTRIES.length} scripts`, 'u'))
    await press(input, '\u{3}')
    await picked
  })

  it('包名去掉 @scope/', async () => {
    const { input, picked, text } = await open('cli lint:fix')
    const [focused] = rows(text())
    expect(focused).toMatch(/^┃ ● {2}cli /u)
    expect(text()).not.toContain('@ruleo/')
    await press(input, '\u{3}')
    await picked
  })

  it('写了说明的每行在脚本名后面显示说明，焦点行再接命令', async () => {
    const owner = { name: 'web', dir: 'web', path: '/r/web', isRoot: false }
    const described: ScriptEntry[] = [
      { package: owner, script: 'dev', command: 'vite', description: '启动开发服务器' },
      { package: owner, script: 'build', command: 'vite build', description: '打包' },
      { package: owner, script: 'preview', command: 'vite preview' },
    ]
    const fake = fakeTerminal(80)
    const picked = pickScript(described, {
      terminal: fake.terminal,
      query: '',
      color: true,
      currentPackage: undefined,
      signal: new AbortController().signal,
    })
    while (!fake.text().includes('esc exit'))
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
    expect(rows(fake.text())).toEqual([
      '┃ ●  web   dev        启动开发服务器    vite',
      '│          build      打包',
      '│          preview',
    ])
    await press(fake.input, '\u{3}')
    await picked
  })

  it.each([
    ['宽字符', '构建', ['┃ ●  web   构建    甲    b', '│          dev     乙']],
    ['emoji', '🚀', ['┃ ●  web   🚀     甲    b', '│          dev    乙']],
  ])('脚本名里有%s时，说明那一列照样对齐', async (_, script, expected) => {
    const owner = { name: 'web', dir: 'web', path: '/r/web', isRoot: false }
    const described: ScriptEntry[] = [
      { package: owner, script, command: 'b', description: '甲' },
      { package: owner, script: 'dev', command: 'd', description: '乙' },
    ]
    const fake = fakeTerminal(80)
    const picked = pickScript(described, {
      terminal: fake.terminal,
      query: '',
      color: true,
      currentPackage: undefined,
      signal: new AbortController().signal,
    })
    while (!fake.text().includes('esc exit'))
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
    expect(rows(fake.text())).toEqual(expected)
    await press(fake.input, '\u{3}')
    await picked
  })

  it('mode.color 是 false 时（NO_COLOR、agent）一个颜色码都没有', async () => {
    const { input, picked, raw } = await open('lint', 100, new AbortController().signal, false)
    // 只看颜色和粗体这类 SGR 码（ESC [ 数字 m）；光标移动、清屏不算
    expect(raw()).not.toMatch(/\u{1B}\[[\d;]*m/u)
    await press(input, '\u{3}')
    await picked
  })

  it('上色时焦点行的脚本名用包的颜色、加粗，别的行的脚本名不上色', async () => {
    const { input, picked, raw } = await open('lint:fix cli')
    const frame = raw().split('❯').at(-1) ?? ''
    const lines = frame
      .split('\n')
      .filter((line) => /^\S*[│┃]/u.test(stripVTControlCharacters(line)))
    const [focused, ...others] = lines
    // 第一个转义码是竖线的颜色，脚本名的颜色和它一样
    const barColor = /\u{1B}\[([\d;]+)m/u.exec(focused ?? '')?.[1]
    expect(focused).toContain(`\u{1B}[${barColor ?? ''}m\u{1B}[1m`)
    expect(others.every((line) => !line.includes('\u{1B}[1m'))).toBe(true)
    await press(input, '\u{3}')
    await picked
  })

  it('当前目录所在的包排最前，标上 ◉ 和 cwd', async () => {
    const fake = fakeTerminal(100)
    const picked = pickScript(ENTRIES, {
      terminal: fake.terminal,
      query: '',
      color: true,
      currentPackage: '@ruleo/frame',
      signal: new AbortController().signal,
    })
    while (!fake.text().includes('esc exit'))
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
    expect(rows(fake.text())[0]).toMatch(/^┃ ◉ {2}frame cwd/u)
    await press(fake.input, '\u{3}')
    await picked
  })
})
