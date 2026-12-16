/**
 * 文字输出的排版：按显示宽度对齐的表格和折行（汉字和全角标点占两格）。
 * 每行不超过 LINE_WIDTH：终端里一折行，对齐就散了。
 * 颜色在对齐、折行之后才加，宽度按不带颜色码的文字算。
 */

import { displayWidth } from '../../index.ts'

/** 每行最多占几格（含缩进）。固定值，不随终端宽度变：管道那头的程序、文档里的例子看到的都一样 */
export const LINE_WIDTH = 100

const COLUMN_GAP = 2
/** 最后一列至少要有这么宽才和前面的列写在同一行：再窄就折成一个词一行了，换到下一行写 */
const MIN_WRAP_WIDTH = 24

/** `info` 里几段事实之间的分隔符 */
export const SEPARATOR = ' · '

type Paint = (text: string) => string
/** 给折好的一行上色；`index` 是第几行 */
type LinePaint = (line: string, index: number) => string

const asIs: LinePaint = (line) => line

interface TableOptions {
  /** 每行前面空几格 */
  indent: number
  /** 每列怎么上色，按列的顺序；`undefined` 是不上色 */
  paint?: (Paint | undefined)[]
}

/** 没有表头的表格。最后一列放不下时折行，续行和这一列对齐；前面的列不折，它们太宽时最后一列换到下一行 */
export function formatTable(rows: string[][], { indent, paint = [] }: TableOptions): string {
  const widths: number[] = []
  for (const row of rows) {
    for (const [index, cell] of row.entries()) {
      widths[index] = Math.max(widths[index] ?? 0, displayWidth(cell))
    }
  }
  return rows.flatMap((row) => formatRow(row, widths, indent, paint)).join('\n')
}

function formatRow(
  row: string[],
  widths: number[],
  indent: number,
  paint: (Paint | undefined)[],
): string[] {
  // 空的格子不上色：只有颜色码的格子会挡住行尾的空格，去不掉
  const painted = (text: string, index: number): string =>
    text === '' ? text : (paint[index]?.(text) ?? text)
  const leading = row.slice(0, -1).map((cell, index) => {
    const padding = ' '.repeat((widths[index] ?? 0) - displayWidth(cell) + COLUMN_GAP)
    return `${painted(cell, index)}${padding}`
  })
  const start = `${' '.repeat(indent)}${leading.join('')}`
  const offset =
    indent + widths.slice(0, row.length - 1).reduce((sum, width) => sum + width + COLUMN_GAP, 0)
  const last = row.at(-1) ?? ''
  // 前面的列太宽，这一行剩不下多少：最后一列换到下一行写，比这一行多缩进两格
  if (LINE_WIDTH - offset < MIN_WRAP_WIDTH) {
    const below =
      last === ''
        ? []
        : formatParagraph(last, indent + COLUMN_GAP, (line) => painted(line, row.length - 1))
    return [start.trimEnd(), ...below]
  }
  return wrapText(last, LINE_WIDTH - offset).map((line, index) =>
    `${index === 0 ? start : ' '.repeat(offset)}${painted(line, row.length - 1)}`.trimEnd(),
  )
}

/** 一段文字折成几行，每行前面空 `indent` 格，连缩进不超过 LINE_WIDTH */
export function formatParagraph(text: string, indent: number, paint: LinePaint = asIs): string[] {
  return wrapText(text, LINE_WIDTH - indent).map(
    (line, index) => `${' '.repeat(indent)}${paint(line, index)}`,
  )
}

/** 一串词（路径、几段事实）用 `gap` 连起来，放不下时在词之间折行；缩进和宽度同上 */
export function formatWords(
  words: string[],
  gap: string,
  indent: number,
  paint: LinePaint = asIs,
): string[] {
  return wrapWords(words, LINE_WIDTH - indent, gap).map(
    (line, index) => `${' '.repeat(indent)}${paint(line, index)}`,
  )
}

/** 给一行里的分隔符上色，其余原样 */
export function paintSeparators(line: string, paint: Paint): string {
  return line.replaceAll(SEPARATOR, () => paint(SEPARATOR))
}

/** 一段文字按宽度折成几行：中文按词折（不把「引用」拆到两行），连着的半角字符（英文单词、路径、命令）不拆开，标点不落在行首 */
export function wrapText(text: string, width: number): string[] {
  return wrap(tokenize(text), width)
}

/** 一串词（路径、脚本名）按宽度折成几行，词之间用 `gap` 隔开 */
export function wrapWords(words: string[], width: number, gap: string): string[] {
  return wrap(
    words.map((text) => ({ text, gap })),
    width,
  )
}

interface Token {
  text: string
  /** 和前一个 token 写在同一行时，中间隔着什么；折行时去掉 */
  gap: string
}

/** 一行放不下下一个 token 就另起一行；比宽度还长的 token 自己占一行 */
function wrap(tokens: Token[], width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const token of tokens) {
    const joined = line === '' ? token.text : `${line}${token.gap}${token.text}`
    if (line === '' || displayWidth(joined) <= width) {
      line = joined
    } else {
      lines.push(line)
      line = token.text
    }
  }
  return [...lines, line]
}

/** 不能落在行首的标点：跟着前面的词走 */
const CLOSING = new Set('，。；：、！？）」』》')
/** 不能落在行尾的标点：跟着后面的词走 */
const OPENING = new Set('（「『《')

/**
 * 中文分词用 Node 自带的 ICU 词典，不用装分词库。第一次要折中文时才建：
 * 它是进程里第一次用到 Intl，要初始化 ICU（约 7ms），只看 info project、没有包配依赖检查的运行用不到
 */
const segmenter: { words?: Intl.Segmenter } = {}

function segmentWords(run: string): string[] {
  segmenter.words ??= new Intl.Segmenter('zh', { granularity: 'word' })
  return Array.from(segmenter.words.segment(run), ({ segment }) => segment)
}

/** 可以折行的最小单位：一个中文词，或一串连着的半角字符；标点并进相邻的词 */
function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let isSpaced = false
  for (const piece of pieces(text)) {
    if (piece === ' ') {
      isSpaced = true
      continue
    }
    const previous = tokens.at(-1)
    const isAttached =
      previous !== undefined &&
      !isSpaced &&
      (CLOSING.has(piece) || OPENING.has(previous.text.at(-1) ?? ''))
    if (isAttached) previous.text += piece
    else tokens.push({ text: piece, gap: isSpaced ? ' ' : '' })
    isSpaced = false
  }
  return tokens
}

/** 依次是：空格、一串连着的半角字符、中文的一个词或一个标点 */
function pieces(text: string): string[] {
  const result: string[] = []
  let run = ''
  const flush = (): void => {
    if (run === '') return
    if (isChinese(run)) result.push(...segmentWords(run))
    else result.push(run)
    run = ''
  }
  for (const character of text) {
    if (character === ' ') {
      flush()
      result.push(character)
    } else {
      // 全角和半角交界的地方断开：一串里只有一种
      if (run !== '' && isChinese(run) !== isChinese(character)) flush()
      run += character
    }
  }
  flush()
  return result
}

/** 按第一个字符看是不是中文（汉字、假名、全角标点）：折行时只有它们要分词。比「占两列」窄，emoji 和谚文不算 */
function isChinese(text: string): boolean {
  return /^[\u{2E80}-\u{9FFF}\u{F900}-\u{FAFF}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{20000}-\u{3FFFD}]/u.test(
    text,
  )
}
