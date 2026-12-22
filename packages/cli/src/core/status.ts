/** 一条命令、一个步骤现在怎么样，各用什么符号和颜色：结果的状态行、运行中的显示、日志和报错共用一套 */

import { styleText } from 'node:util'

/** 跑完以后的状态：通过、通过但有警告、发现问题、本身出错 */
export type FinalStatus = 'error' | 'issues' | 'ok' | 'warning'

/** 还没跑完的：在跑，或在等别的先跑完 */
export type Status = FinalStatus | 'running' | 'waiting'

type Format = Parameters<typeof styleText>[0]

export type Paint = (format: Format, text: string) => string

const SYMBOLS: Record<Exclude<Status, 'running'>, string> = {
  ok: '✓',
  warning: '⚠',
  issues: '✗',
  error: '!',
  waiting: '·',
}

const COLORS: Record<Status, Format> = {
  ok: 'green',
  warning: 'yellow',
  issues: 'red',
  error: 'red',
  running: 'cyan',
  waiting: 'dim',
}

/**
 * 转圈的每一帧，都占一列：2×2 的 4 个点，每帧空一个，空位顺时针走。
 * 盲文字符有 4 行点，用中间两行：用上面两行会比文字的水平中线高出一截
 */
const FRAMES = ['⠖', '⠲', '⠴', '⠦']

export function createPaint(isColored: boolean): Paint {
  // validateStream: false：要不要上色已经按 Io 判断过了，不让 Node 再去看 process.stdout
  return (format, text) => (isColored ? styleText(format, text, { validateStream: false }) : text)
}

/** `frame` 是转到第几帧，只有 running 用 */
export function statusMark(status: Status, paint: Paint, frame = 0): string {
  const symbol = status === 'running' ? FRAMES[frame % FRAMES.length]! : SYMBOLS[status]
  return paint(COLORS[status], symbol)
}
