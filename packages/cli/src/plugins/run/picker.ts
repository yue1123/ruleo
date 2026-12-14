/**
 * 选择列表，手写在 readline 的 keypress 事件上：实测比现成的库少 4–18 ms 加载，Esc 和 Ctrl+C 都能还原终端
 * （试过的库里有两个按 Esc 没反应，一个按 Ctrl+C 崩溃）。
 *
 * 输入文字搜索、Backspace 删除，↑↓ 或 Ctrl+P / Ctrl+N 移动，Enter 选中（没有匹配时不做事），Esc / Ctrl+C 取消。
 * 最多显示 10 行，加一行「匹配数/总数」。选中或取消后关掉 raw mode、移除监听、pause 输入、清掉画出的行，
 * 之后才能把终端交给子进程。
 */

import type { Key } from 'node:readline'

import { emitKeypressEvents } from 'node:readline'

import type { Terminal } from '../../index.ts'
import type { Paint, Style } from './color.ts'
import type { Ranked, ScriptEntry } from './search.ts'

import { rank } from './search.ts'
import { painter, packageColor } from './color.ts'

const VISIBLE_ROWS = 10
const PROMPT = '运行哪个脚本 › '
const HINT = '↑↓ 选择，回车运行，Esc 取消'
/** 回到画面第一行的开头，清掉它和下面所有的行 */
const CLEAR = '\r\u{1B}[J'
/** 终端没告诉我们有多宽时按 80 列 */
const DEFAULT_COLUMNS = 80

export interface PickOptions {
  terminal: Terminal
  /** 搜索框里预先填好的词 */
  query: string
  /** 当前目录所在的包名：它的脚本排前面 */
  currentPackage: string | undefined
  /** 进程被终止时取消 */
  signal: AbortSignal
}

/** 列表的状态：查询、排好的结果、光标在第几个结果上、窗口从第几个开始显示 */
interface State {
  query: string
  rows: Ranked[]
  cursor: number
  top: number
}

/** 改变状态的动作；选中和取消让列表结束，不经过 reduce */
type Edit = { type: 'erase' } | { type: 'move'; step: -1 | 1 } | { type: 'type'; text: string }
type Action = Edit | { type: 'cancel' } | { type: 'select' }

const SELECT: Action = { type: 'select' }
const CANCEL: Action = { type: 'cancel' }
const UP: Action = { type: 'move', step: -1 }
const DOWN: Action = { type: 'move', step: 1 }

/** 按键 → 动作，键名是 readline 解析出来的 */
const KEYS: Partial<Record<string, Action>> = {
  return: SELECT,
  enter: SELECT,
  escape: CANCEL,
  up: UP,
  down: DOWN,
  backspace: { type: 'erase' },
}
const CTRL_KEYS: Partial<Record<string, Action>> = { c: CANCEL, p: UP, n: DOWN }

/** 选中的脚本；取消时是 undefined */
export function pickScript(
  entries: ScriptEntry[],
  options: PickOptions,
): Promise<ScriptEntry | undefined> {
  const { input, output } = options.terminal
  const { currentPackage, signal } = options
  const layout: Layout = {
    paint: painter(output),
    total: entries.length,
    package: maxWidth(entries.map((entry) => entry.package.name)),
    script: maxWidth(entries.map((entry) => entry.script)),
  }
  const search = (query: string): State => ({
    query,
    rows: rank(entries, query, currentPackage),
    cursor: 0,
    top: 0,
  })
  let state = search(options.query)

  return new Promise((resolve, reject) => {
    const render = (): void => {
      // 少用一列：写满一行时有的终端会自动换行，往回移的行数就对不上了
      const width = (output.columns || DEFAULT_COLUMNS) - 1
      const { lines, cursorColumn } = draw(state, layout, width)
      output.write(`${CLEAR}${lines.join('\n')}${moveBack(lines.length, cursorColumn)}`)
    }
    const finish = (settle: () => void): void => {
      input.setRawMode(false)
      input.off('keypress', onKeypress)
      output.off('resize', render)
      signal.removeEventListener('abort', onAbort)
      input.pause()
      output.write(CLEAR)
      settle()
    }
    function onAbort(): void {
      finish(() => {
        resolve(undefined)
      })
    }
    function onKeypress(text: string | undefined, key: Key | undefined): void {
      try {
        const action = actionOf(text, key)
        if (action === undefined) return
        if (action.type === 'cancel') {
          onAbort()
          return
        }
        if (action.type === 'select') {
          const chosen = state.rows[state.cursor]?.entry
          if (chosen !== undefined)
            finish(() => {
              resolve(chosen)
            })
          return
        }
        state = reduce(state, action, search)
        render()
      } catch (error) {
        // 出错也要还原终端，不然 shell 留在 raw mode 里
        finish(() => {
          reject(error)
        })
      }
    }

    emitKeypressEvents(input)
    input.setRawMode(true)
    input.on('keypress', onKeypress)
    input.resume()
    output.on('resize', render)
    signal.addEventListener('abort', onAbort)
    render()
  })
}

function actionOf(text: string | undefined, key: Key | undefined): Action | undefined {
  const name = key?.name ?? ''
  if (key?.ctrl === true) return CTRL_KEYS[name]
  const action = KEYS[name]
  if (action !== undefined) return action
  // 能显示的字符（包括输入法一次给出的几个字）；控制字符和 Alt 组合键不算输入
  const isText = text !== undefined && key?.meta !== true && /^\P{Cc}+$/u.test(text)
  return isText ? { type: 'type', text } : undefined
}

function reduce(state: State, action: Edit, search: (query: string) => State): State {
  switch (action.type) {
    case 'type': {
      return search(state.query + action.text)
    }
    case 'erase': {
      return state.query === '' ? state : search([...state.query].slice(0, -1).join(''))
    }
    case 'move': {
      const cursor = Math.min(
        Math.max(state.cursor + action.step, 0),
        Math.max(state.rows.length - 1, 0),
      )
      // 光标移出窗口时才滚动
      const top = Math.min(cursor, Math.max(state.top, cursor - VISIBLE_ROWS + 1))
      return { ...state, cursor, top }
    }
  }
}

/** 画面里不随输入变的部分：怎么上色、一共几个脚本、包名和脚本名两列多宽 */
interface Layout {
  paint: Paint
  total: number
  package: number
  script: number
}

/** 一段文字和它的样式 */
interface Segment {
  text: string
  styles: Style[]
}

function draw(
  state: State,
  layout: Layout,
  width: number,
): { lines: string[]; cursorColumn: number } {
  const { paint } = layout
  // 查询太长时只显示末尾：光标总在最后
  const query = keepEnd(state.query, width - displayWidth(`? ${PROMPT}`))
  const header = `${paint(['cyan'], '?')} ${PROMPT}${query}`
  const rows = state.rows
    .slice(state.top, state.top + VISIBLE_ROWS)
    .map((row, offset) => drawRow(row, state.top + offset === state.cursor, layout, width))
  const count = fit(
    [{ text: `  ${String(state.rows.length)}/${String(layout.total)}  ${HINT}`, styles: ['dim'] }],
    width,
    paint,
  )
  return { lines: [header, ...rows, count], cursorColumn: displayWidth(`? ${PROMPT}${query}`) }
}

/** 一行：选中标记、包名（每个包一种颜色）、脚本名（粗体）、命令原文（暗色，放不下就截断） */
function drawRow(
  { entry, highlights }: Ranked,
  isSelected: boolean,
  layout: Layout,
  width: number,
): string {
  const { name } = entry.package
  const gap = (used: number, column: number): Segment => ({
    text: ' '.repeat(column - used + 2),
    styles: [],
  })
  return fit(
    [
      { text: isSelected ? '❯ ' : '  ', styles: ['cyan'] },
      ...marked(name, highlights.package, [packageColor(name)]),
      gap(displayWidth(name), layout.package),
      ...marked(entry.script, highlights.script, ['bold']),
      gap(displayWidth(entry.script), layout.script),
      { text: entry.command.replaceAll(/\s+/gu, ' '), styles: ['dim'] },
    ],
    width,
    layout.paint,
  )
}

/** 匹配到的字符加下划线：按「是不是匹配到的」切成几段 */
function marked(text: string, positions: ReadonlySet<number>, styles: Style[]): Segment[] {
  const segments: (Segment & { isHit: boolean })[] = []
  for (const [index, char] of [...text].entries()) {
    const isHit = positions.has(index)
    const last = segments.at(-1)
    if (last?.isHit === isHit) last.text += char
    else segments.push({ text: char, styles: isHit ? [...styles, 'underline'] : styles, isHit })
  }
  return segments
}

/** 按显示宽度截到 width 列，截掉的地方补 …。先截再上色：转义序列不占宽度 */
function fit(segments: Segment[], width: number, paint: Paint): string {
  const total = segments.reduce((sum, segment) => sum + displayWidth(segment.text), 0)
  const budget = total <= width ? width : width - 1
  let used = 0
  const parts: string[] = []
  for (const { text, styles } of segments) {
    let kept = ''
    for (const char of text) {
      if (used + charWidth(char) > budget) {
        if (kept !== '') parts.push(paint(styles, kept))
        return `${parts.join('')}…`
      }
      used += charWidth(char)
      kept += char
    }
    if (kept !== '') parts.push(paint(styles, kept))
  }
  return parts.join('')
}

function keepEnd(text: string, width: number): string {
  if (displayWidth(text) <= width) return text
  const chars = [...text]
  let used = 1
  let start = chars.length
  while (start > 0 && used + charWidth(chars[start - 1] ?? '') <= width) {
    start -= 1
    used += charWidth(chars[start] ?? '')
  }
  return `…${chars.slice(start).join('')}`
}

/** 画完以后光标在最后一行的末尾：移回第一行，停在查询的后面 */
function moveBack(lineCount: number, column: number): string {
  const up = lineCount > 1 ? `\u{1B}[${String(lineCount - 1)}A` : ''
  return `${up}\r\u{1B}[${String(column)}C`
}

function maxWidth(texts: string[]): number {
  return Math.max(0, ...texts.map((text) => displayWidth(text)))
}

/** 中日韩文字、全角符号和 emoji 占两列 */
const WIDE =
  /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1F300}-\u{1F64F}\u{1F900}-\u{1F9FF}\u{20000}-\u{3FFFD}]/u

function charWidth(char: string): number {
  return WIDE.test(char) ? 2 : 1
}

function displayWidth(text: string): number {
  let width = 0
  for (const char of text) width += charWidth(char)
  return width
}
