/**
 * 选择列表：@clack/core 的 AutocompletePrompt 管按键、搜索框和还原终端，画面由本文件的 render 画：
 *
 *   ❯ type to filter…                                   14 scripts
 *
 *   │ ●  root        dev
 *   │                build
 *   │ ◉  web   cwd   dev
 *   ┃                build    vite build --outDir dist
 *   │ ●  api         dev
 *
 *   ↑↓ select  ·  ⏎ run  ·  esc exit
 *
 * 按包分组，包名只写在每组的第一行（滚动时可见的第一行也写），命令原文只在焦点行显示。排序用 search.ts
 * 的 rank，组的顺序按组里最匹配的一个。clack 执行到这里才加载，`ruleo run --json`、`--help` 都不加载。
 */

import type { AutocompletePrompt } from '@clack/core'

import { stripVTControlCharacters } from 'node:util'

import type { Style } from './color.ts'
import type { Terminal } from '../../index.ts'
import type { Ranked, ScriptEntry } from './search.ts'

import { rank } from './search.ts'
import { painter, packageColor } from './color.ts'

export interface PickOptions {
  terminal: Terminal
  /** 搜索框里预先填好的词 */
  query: string
  /** 当前目录所在的包名：它的脚本排前面，标上 cwd */
  currentPackage: string | undefined
  /** 进程被终止时取消 */
  signal: AbortSignal
}

interface Row {
  value: Ranked
}

type Prompt = Omit<AutocompletePrompt<Row>, 'prompt'>

const PLACEHOLDER = 'type to filter…'
const NO_MATCH = 'no matching script'
/** 列表以外占的行：搜索框、空行、空行、提示 */
const CHROME_ROWS = 4
const MAX_ROWS = 12
const COMMAND_GAP = ' '.repeat(4)

/** 选中的脚本；取消时是 undefined */
export async function pickScript(
  entries: ScriptEntry[],
  { terminal, query, currentPackage, signal }: PickOptions,
): Promise<ScriptEntry | undefined> {
  const { AutocompletePrompt, isCancel } = await import('@clack/core')
  const draw = drawer(entries, terminal.output, currentPackage)
  // clack 每画一次都取一遍 options，换了搜索词才重新排。新排出的都是新对象，clack 找不到原来的焦点，
  // 就停在第一个（最匹配的）上；沿用旧对象的话，焦点会留在上一次的那个上
  let cached: { query: string; rows: Row[] } | undefined
  const chosen = await new AutocompletePrompt<Row>({
    input: terminal.input,
    output: terminal.output,
    signal,
    initialUserInput: query,
    options() {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- clack 只经 this 给出搜索框里的字
      const { userInput } = this
      if (cached?.query !== userInput) {
        const rows = grouped(rank(entries, userInput, currentPackage)).map((value) => ({ value }))
        cached = { query: userInput, rows }
      }
      return cached.rows
    },
    // 没有匹配时回车，clack 会给出 undefined：报错让列表留着
    validate: (value) => (value === undefined ? NO_MATCH : undefined),
    render() {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- clack 经 this 给出状态
      return draw(this)
    },
  }).prompt()
  return chosen === undefined || Array.isArray(chosen) || isCancel(chosen)
    ? undefined
    : chosen.entry
}

/** 同一个包的排在一起：组按组里第一个出现的先后，组内保持 rank 的顺序 */
function grouped(ranked: Ranked[]): Ranked[] {
  const order = [...new Set(ranked.map((row) => row.entry.package.name))]
  return order.flatMap((name) => ranked.filter((row) => row.entry.package.name === name))
}

function drawer(
  entries: ScriptEntry[],
  output: NodeJS.WriteStream,
  currentPackage: string | undefined,
): (prompt: Prompt) => string {
  const paint = painter(output)
  const tagWidth = currentPackage === undefined ? 0 : ' cwd'.length
  const packageWidth = Math.max(...entries.map(({ package: { name } }) => name.length)) + tagWidth
  const total = `${entries.length} scripts`

  return (prompt) => {
    // 写满一行时有的终端会自动换行：少用一列
    const columns = (output.columns || 80) - 1
    switch (prompt.state) {
      case 'submit': {
        const chosen = prompt.value
        return chosen === undefined || Array.isArray(chosen)
          ? ''
          : `${paint(['cyan'], '❯')} ${packageName(chosen.entry)} ${chosen.entry.script}`
      }
      case 'cancel': {
        return `${paint(['cyan'], '❯')} ${paint(['dim', 'strikethrough'], prompt.userInput)}`
      }
      default: {
        return [header(prompt, columns), '', ...list(prompt, columns), '', footer(prompt)].join(
          '\n',
        )
      }
    }
  }

  function header(prompt: Prompt, columns: number): string {
    const typed =
      prompt.userInput === ''
        ? `${prompt.userInputWithCursor}${paint(['yellow', 'dim'], PLACEHOLDER)}`
        : paint(['yellow'], prompt.userInputWithCursor)
    const shown = prompt.filteredOptions.length
    const count = shown === entries.length ? total : `${shown} / ${total}`
    const left = `${paint(['cyan'], '❯')} ${typed}`
    const gap = columns - width(stripVTControlCharacters(left)) - count.length
    return gap > 1 ? `${left}${' '.repeat(gap)}${paint(['dim'], count)}` : left
  }

  function footer(prompt: Prompt): string {
    const hint = [
      `${paint([], '↑↓')} ${paint(['dim'], 'select')}`,
      `${paint([], '⏎')} ${paint(['dim'], 'run')}`,
      `${paint([], 'esc')} ${paint(['dim'], 'exit')}`,
    ].join(paint(['yellow'], '  ·  '))
    return prompt.state === 'error' ? `${paint(['yellow'], prompt.error)}  ${hint}` : hint
  }

  function list(prompt: Prompt, columns: number): string[] {
    const rows = prompt.filteredOptions
    const height = Math.max(Math.min(MAX_ROWS, (output.rows || 24) - CHROME_ROWS - 1), 3)
    // 不记上一次滚到哪：焦点尽量在中间，到两头时贴边
    const start = Math.max(
      Math.min(prompt.cursor - Math.floor(height / 2), rows.length - height),
      0,
    )
    return rows.slice(start, start + height).map(({ value }, offset) => {
      const index = start + offset
      const isFocused = index === prompt.cursor
      const isGroupStart =
        offset === 0 || rows[index - 1]?.value.entry.package !== value.entry.package
      return line(value, isFocused, isGroupStart, columns)
    })
  }

  function line(
    { entry, highlights }: Ranked,
    isFocused: boolean,
    isGroupStart: boolean,
    columns: number,
  ): string {
    const owner = entry.package
    const isCurrent = owner.name === currentPackage
    const color: Style = owner.isRoot ? 'gray' : packageColor(owner.name)
    const bar = isFocused ? paint(['cyan'], '┃') : paint(['gray'], '│')
    const dot = isGroupStart ? paint([color], isCurrent ? '◉' : '●') : ' '
    const name = isGroupStart
      ? `${marked(owner.name, highlights.package, [color])}${isCurrent ? paint(['dim'], ' cwd') : ''}`
      : ''
    const nameWidth = isGroupStart ? owner.name.length + (isCurrent ? tagWidth : 0) : 0
    const script = marked(entry.script, highlights.script, isFocused ? ['bold'] : [])
    const head = `${bar} ${dot}  ${name}${' '.repeat(packageWidth - nameWidth)}   ${script}`
    if (!isFocused) return head
    const room = columns - width(stripVTControlCharacters(head)) - COMMAND_GAP.length
    const command = truncate(entry.command.replaceAll(/\s+/gu, ' '), room)
    return command === '' ? head : `${head}${COMMAND_GAP}${paint(['dim'], command)}`
  }

  function packageName(entry: ScriptEntry): string {
    const owner = entry.package
    return paint([owner.isRoot ? 'gray' : packageColor(owner.name)], owner.name)
  }

  function marked(text: string, positions: ReadonlySet<number>, styles: Style[]): string {
    return [...text]
      .map((char, index) => paint(positions.has(index) ? [...styles, 'underline'] : styles, char))
      .join('')
  }
}

/** 东亚宽字符占两列 */
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u

function width(text: string): number {
  let total = 0
  for (const char of text) total += WIDE.test(char) ? 2 : 1
  return total
}

/** 截到 room 列以内，截掉了补 … */
function truncate(text: string, room: number): string {
  if (width(text) <= room) return text
  if (room <= 1) return ''
  let kept = ''
  for (const char of text) {
    if (width(kept) + width(char) > room - 1) break
    kept += char
  }
  return `${kept}…`
}
