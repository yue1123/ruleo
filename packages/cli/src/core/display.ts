/**
 * 运行中的显示：命令还没有结果时，在 stderr 上一行一项写着在做什么，结果出来之前清掉。
 * 只在人对着终端看的时候画（stderr 接着终端，不是 agent 和 CI），其余时候什么都不写。
 *
 * - 画在最下面，光标停在它下一行的行首；日志经 `write` 写，插在它上面
 * - 转圈时只改每行的第一个字符，不重画整行、也不动光标：git 经 ssh 直接在终端里问密码时，
 *   问题写在光标的位置，不会被盖掉
 * - 很快就跑完的不画，免得闪一下
 * - 不隐藏光标：进程随时可能被杀掉，没有要还原的东西就不会把终端弄坏
 */

import { stripVTControlCharacters } from 'node:util'

import type { Io } from './io.ts'
import type { Paint, Status } from './status.ts'

import { isHumanRun, shouldColor } from './io.ts'
import { statusMark, createPaint } from './status.ts'
import { displayWidth } from '../api/display-width.ts'

/** 过多久还没跑完才画（毫秒） */
const DELAY = 200
/** 多久转一下（毫秒） */
const INTERVAL = 80

interface RowContent {
  /** 在做什么，或哪一条命令 */
  label: string
  /** 跟在后面、变暗的说明 */
  detail?: string | undefined
  status: Status
}

export interface Row {
  update: (changes: Partial<RowContent>) => void
  /** 有结果了：去掉说明，以后的 `update` 都不算，不会从 ✓、✗ 变回转圈 */
  finish: (status: Status) => void
  remove: () => void
}

export interface Display {
  /** 写 stderr：在画着的内容上面插进去。`text` 要以换行结尾 */
  write: (text: string) => void
  /** 加一行，没有 `remove` 之前一直在 */
  add: (content: RowContent) => Row
  /** 执行期间不画：终端交给了子进程 */
  pauseWhile: <Value>(task: () => Promise<Value>) => Promise<Value>
  /** 清掉，以后也不再画 */
  stop: () => void
}

export function createDisplay(io: Io): Display {
  const { stderr, signal } = io
  const terminal = isWatched(io) ? io.stderrTerminal : undefined
  const paint = createPaint(shouldColor(io.env, terminal !== undefined))
  const rows = new Set<RowContent>()
  const state: {
    /** 画着的每一行是什么状态；还没画、清掉了是空的 */
    drawn: Status[]
    frame: number
    timer?: NodeJS.Timeout | undefined
    isVisible: boolean
    paused: number
    isStopped: boolean
  } = { drawn: [], frame: 0, isVisible: false, paused: 0, isStopped: false }

  /** 回到画着的第一行，从那里清到底 */
  const erasing = (): string => {
    const { length } = state.drawn
    state.drawn = []
    return length === 0 ? '' : `\u{1B}[${String(length)}A\r\u{1B}[J`
  }

  const drawing = (): string => {
    if (terminal === undefined || !state.isVisible) return ''
    // 有的伪终端报的大小是 0
    const shown = fit([...rows], terminal.rows || 24)
    state.drawn = shown.map(({ status }) => status)
    return shown
      .map((row) => `${formatRow(row, terminal.columns || 80, { paint, frame: state.frame })}\n`)
      .join('')
  }

  /** 先清再画，中间插进 `text`；一次写完，不会看到清掉以后的空白 */
  const redraw = (text = ''): void => {
    const output = `${erasing()}${text}${drawing()}`
    if (output !== '') stderr(output)
  }

  /** 只改在跑的那几行的第一个字符：记下光标、上去改、回来 */
  const tick = (): void => {
    state.frame += 1
    const mark = statusMark('running', paint, state.frame)
    const output = state.drawn
      .map((status, index) =>
        status === 'running'
          ? `\u{1B}7\u{1B}[${String(state.drawn.length - index)}A\r${mark}\u{1B}8`
          : '',
      )
      .join('')
    if (output !== '') stderr(output)
  }

  const hide = (): void => {
    clearTimeout(state.timer)
    state.timer = undefined
    state.isVisible = false
    const output = erasing()
    if (output !== '') stderr(output)
  }

  /** 有东西可画就开始计时，没有就清掉 */
  const refresh = (): void => {
    if (rows.size === 0 || state.paused > 0 || state.isStopped) {
      hide()
    } else if (state.isVisible) {
      redraw()
    } else {
      // 定时器都不拦着进程退出：插件的 run 永远不结束时，进程外壳要靠事件循环空了来发现
      state.timer ??= setTimeout(() => {
        state.isVisible = true
        redraw()
        state.timer = setInterval(tick, INTERVAL).unref()
      }, DELAY).unref()
    }
  }

  const stop = (): void => {
    if (state.isStopped) return
    state.isStopped = true
    signal.removeEventListener('abort', stop)
    if (terminal !== undefined) hide()
  }
  signal.addEventListener('abort', stop, { once: true })

  return {
    write: redraw,
    add(content) {
      if (terminal === undefined) return { update: () => {}, finish: () => {}, remove: () => {} }
      const row = { ...content }
      const result = { isFinished: false }
      const update = (changes: Partial<RowContent>): void => {
        if (result.isFinished) return
        const next = { ...row, ...changes }
        const isSame =
          next.label === row.label && next.detail === row.detail && next.status === row.status
        if (isSame) return
        Object.assign(row, next)
        if (rows.has(row)) refresh()
      }
      rows.add(row)
      refresh()
      return {
        update,
        finish(status) {
          update({ status, detail: undefined })
          result.isFinished = true
        },
        remove() {
          if (rows.delete(row)) refresh()
        },
      }
    },
    async pauseWhile(task) {
      state.paused += 1
      if (terminal !== undefined) refresh()
      try {
        return await task()
      } finally {
        state.paused -= 1
        if (terminal !== undefined) refresh()
      }
    },
    stop,
  }
}

/** 有人在看 stderr：接着终端，能移动光标，不是 agent 和 CI */
function isWatched({ env, stderrTerminal }: Io): boolean {
  return stderrTerminal !== undefined && env.TERM !== 'dumb' && isHumanRun(env)
}

/** 比终端高的部分回不去、清不掉：放不下的合成一行 */
function fit(rows: RowContent[], height: number): RowContent[] {
  // 留一行给光标
  const limit = Math.max(1, height - 1)
  if (rows.length <= limit) return rows
  const shown = rows.slice(0, limit - 1)
  const rest = rows.length - shown.length
  return [...shown, { label: `还有 ${String(rest)} 项`, status: 'running' }]
}

/** 一行放不下的截掉：折成两行的话，往上回几行就数错了 */
function formatRow(
  { label, detail, status }: RowContent,
  columns: number,
  { paint, frame }: { paint: Paint; frame: number },
): string {
  // 符号和空格占两列，最后一列空着：写满时有的终端会折行
  const width = columns - 3
  const shownLabel = truncate(label, width)
  const rest = width - displayWidth(shownLabel) - 2
  const shownDetail = detail === undefined || rest <= 1 ? '' : truncate(detail, rest)
  return `${statusMark(status, paint, frame)} ${shownLabel}${shownDetail === '' ? '' : `  ${paint('dim', shownDetail)}`}`
}

function truncate(text: string, width: number): string {
  const line = stripVTControlCharacters(text).replaceAll(/\s+/gu, ' ').trim()
  if (displayWidth(line) <= width) return line
  let kept = ''
  let used = 0
  for (const character of line) {
    used += displayWidth(character)
    if (used > width - 1) break
    kept += character
  }
  return `${kept}…`
}
