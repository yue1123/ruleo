/**
 * 选择列表：@clack/core 的 AutocompletePrompt 管按键、搜索框和还原终端，画面由本文件的 render 画
 * （搜索框上面空一行，和命令行隔开）：
 *
 *   ❯ type to filter…                   14 scripts
 *
 *   │ ●  root        dev
 *   │                build
 *   │ ◉  web   cwd   dev
 *   ┃                build    打包到 dist/    vite build --outDir dist
 *   │ ●  api         dev
 *
 *   ↑↓ select  ·  ⏎ run  ·  esc exit
 *
 * 脚本数靠右对齐到列表的宽度（列表窄时按 MIN_HEADER_WIDTH），不对齐到终端最右边。
 * 有说明（ruleo.config.ts 里写的）时每行在脚本名后面显示说明。按包分组，包名去掉 `@scope/`、只写在每组的第一行（滚动时可见的第一行也写），焦点的竖线用包的颜色，
 * 命令原文只在焦点行显示。排序用 search.ts
 * 的 rank，组的顺序按组里最匹配的一个。clack 执行到这里才加载，`ruleo run --json`、`--help` 都不加载。
 */

import type { AutocompletePrompt } from '@clack/core'

import { stripVTControlCharacters } from 'node:util'

import type { Style } from './color.ts'
import type { Terminal } from '../../index.ts'
import type { Ranked, ScriptEntry } from './search.ts'

import { rank, shortName } from './search.ts'
import { painter, packageColors } from './color.ts'

export interface PickOptions {
  terminal: Terminal
  /** 搜索框里预先填好的词 */
  query: string
  /** 上不上色：`mode.color` */
  color: boolean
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
/** 列表以外占的行：空行、搜索框、空行、空行、提示 */
const CHROME_ROWS = 5
/** 列表很窄时脚本数也至少在这一列靠右，和提示文字隔开 */
const MIN_HEADER_WIDTH = 48
const MAX_ROWS = 12
const COMMAND_GAP = ' '.repeat(4)
/** 一行里包名和脚本名以外的列：`│ ●  ` 和包名后面的三个空格 */
const ROW_GAPS = 8

/** 选中的脚本；取消时是 undefined */
export async function pickScript(
  entries: ScriptEntry[],
  { terminal, query, color, currentPackage, signal }: PickOptions,
): Promise<ScriptEntry | undefined> {
  const { AutocompletePrompt, isCancel } = await import('@clack/core')
  if (signal.aborted) return undefined
  const draw = drawer(entries, terminal.output, { color, currentPackage })
  // clack 每画一次都取一遍 options，换了搜索词才重新排。新排出的都是新对象，clack 找不到原来的焦点，
  // 就停在第一个（最匹配的）上；沿用旧对象的话，焦点会留在上一次的那个上
  let cached: { query: string; rows: Row[] } | undefined
  const prompt = new AutocompletePrompt<Row>({
    input: terminal.input,
    output: terminal.output,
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
  })
  // 空行上按 Ctrl+D，readline 会自己关掉并暂停输入，clack 不知道，会一直等下去：按取消处理
  prompt.on('key', () => {
    if (terminal.input.isPaused()) prompt.state = 'cancel'
  })
  // 不把 signal 交给 clack：它收到后直接结束，不清掉列表。当成按了 Esc，收尾和取消一样
  const cancel = (): void => {
    terminal.input.emit('keypress', '\u{1B}', { name: 'escape', sequence: '\u{1B}' })
  }
  signal.addEventListener('abort', cancel, { once: true })
  const chosen = await prompt.prompt()
  signal.removeEventListener('abort', cancel)
  // 取消时清掉了列表，只剩画面开头的空行，clack 收尾又换了一行：退回这两行，终端回到运行前的样子
  if (isCancel(chosen)) terminal.output.write('\u{1B}[2A')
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
  { color, currentPackage }: { color: boolean; currentPackage: string | undefined },
): (prompt: Prompt) => string {
  const paint = painter(color)
  const colors = packageColors(
    entries.filter((entry) => !entry.package.isRoot).map((entry) => entry.package.name),
  )
  const tagWidth = currentPackage === undefined ? 0 : ' cwd'.length
  const shown = displayNames(entries)
  const packageWidth = Math.max(...Array.from(shown.values(), ({ text }) => width(text))) + tagWidth
  const total = `${entries.length} scripts`
  const hasDescriptions = entries.some((entry) => entry.description !== undefined)
  const scriptWidth = Math.max(...entries.map((entry) => width(entry.script)))
  const descriptionWidth = Math.max(0, ...entries.map((entry) => width(entry.description ?? '')))
  const descriptionColumn = hasDescriptions ? COMMAND_GAP.length + descriptionWidth : 0
  // 不含焦点行命令的一行有多宽：`│ ●  `、包名、三个空格、脚本名、说明
  const rowWidth = ROW_GAPS + packageWidth + scriptWidth + descriptionColumn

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
      // 取消时什么都不留，终端回到运行前的样子
      case 'cancel': {
        return ''
      }
      default: {
        return ['', header(prompt, columns), '', ...list(prompt, columns), '', footer(prompt)].join(
          '\n',
        )
      }
    }
  }

  /**
   * 包名和脚本名各占几列。终端放不下时截断它们：折成两行的话，12 个脚本会占 24 行，搜索框和焦点都滚出屏幕。
   * 先截包名，最多截到一半，还放不下再截脚本名
   */
  function columnWidths(columns: number): { package: number; script: number } {
    const room = Math.max(columns - ROW_GAPS, 2)
    const packageColumn = Math.min(packageWidth, Math.max(room - scriptWidth, Math.floor(room / 2)))
    return { package: packageColumn, script: Math.min(scriptWidth, room - packageColumn) }
  }

  /** 搜索框，脚本数靠右：右边对齐到列表的宽度，不超过终端 */
  function header(prompt: Prompt, columns: number): string {
    // 输入的字用终端的默认前景色：深色主题里是白色，浅色主题里也看得清
    const typed =
      prompt.userInput === ''
        ? `${prompt.userInputWithCursor}${paint(['gray'], PLACEHOLDER)}`
        : typedText(prompt)
    const shown = prompt.filteredOptions.length
    const count = shown === entries.length ? total : `${shown} / ${total}`
    const left = `${paint(['cyan'], '❯')} ${typed}`
    const right = Math.min(columns, Math.max(rowWidth, MIN_HEADER_WIDTH))
    const gap = right - width(stripVTControlCharacters(left)) - count.length
    // 字打多了放不下脚本数时不显示它
    return gap > 1 ? `${left}${' '.repeat(gap)}${paint(['dim'], count)}` : left
  }

  /**
   * 输入的字和光标。不用 clack 的 userInputWithCursor：1.6.0 里光标不在末尾时，它把列表焦点的序号当成了光标的位置。
   * 真正的位置 `_cursor` 在类型里是 protected
   */
  function typedText(prompt: Prompt): string {
    const position = Reflect.get(prompt, '_cursor') as number
    const [under, ...after] = prompt.userInput.slice(position)
    return under === undefined
      ? `${prompt.userInput}\u{2588}`
      : `${prompt.userInput.slice(0, position)}${paint(['inverse'], under)}${after.join('')}`
  }

  function footer(prompt: Prompt): string {
    const hint = [
      `↑↓ ${paint(['dim'], 'select')}`,
      `⏎ ${paint(['dim'], 'run')}`,
      `esc ${paint(['dim'], 'exit')}`,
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
    const color = colorOf(entry)
    // 焦点行的竖线和脚本名都用包的颜色；根目录的灰色太淡，用亮白
    const focusColor: Style = owner.isRoot ? 'whiteBright' : color
    const bar = isFocused ? paint([focusColor], '┃') : paint(['gray'], '│')
    const dot = isGroupStart ? paint([color], isCurrent ? '◉' : '●') : ' '
    const widths = columnWidths(columns)
    const tag = isCurrent ? tagWidth : 0
    const { text: fullName, offset } = shown.get(owner.name) ?? { text: owner.name, offset: 0 }
    const positions = new Set(
      [...highlights.package].filter((index) => index >= offset).map((index) => index - offset),
    )
    const shortName = truncate(fullName, widths.package - tag)
    const name = isGroupStart
      ? `${marked(shortName, positions, [color])}${isCurrent ? paint(['dim'], ' cwd') : ''}`
      : ''
    const nameWidth = isGroupStart ? width(shortName) + tag : 0
    const scriptName = truncate(entry.script, widths.script)
    const script = marked(scriptName, highlights.script, isFocused ? ['bold', focusColor] : [])
    // 有说明时脚本名补齐到同一列，说明对齐成一列
    const scriptPad = hasDescriptions ? ' '.repeat(widths.script - width(scriptName)) : ''
    const head = ` ${dot}  ${name}${' '.repeat(Math.max(widths.package - nameWidth, 0))}   ${script}${scriptPad}`
    const text = withTails(head, { entry, highlights }, isFocused, columns - 1)
    return `${bar}${text}`
  }

  /** 在 head 后面接说明，焦点行再接命令，放不下就截断：总宽不超过 room */
  function withTails(
    head: string,
    { entry, highlights }: Ranked,
    isFocused: boolean,
    room: number,
  ): string {
    // 说明是灰色（焦点行用正常的颜色），命令更暗：两段挨着时分得清
    const tails: { text: string; positions: ReadonlySet<number>; styles: Style[] }[] = [
      ...(entry.description === undefined
        ? []
        : [
            {
              text: entry.description,
              positions: highlights.description,
              styles: isFocused ? [] : (['gray'] as Style[]),
            },
          ]),
      ...(isFocused
        ? [
            {
              text: entry.command.replaceAll(/\s+/gu, ' '),
              positions: new Set<number>(),
              styles: ['dim'] as Style[],
            },
          ]
        : []),
    ]
    let text = head
    for (const { text: tail, positions, styles } of tails) {
      const shown = truncate(
        tail,
        room - width(stripVTControlCharacters(text)) - COMMAND_GAP.length,
      )
      if (shown === '') break
      text += `${COMMAND_GAP}${marked(shown, positions, styles)}`
    }
    return text
  }

  function packageName(entry: ScriptEntry): string {
    const name = entry.package.name
    return paint([colorOf(entry)], shown.get(name)?.text ?? name)
  }

  function colorOf({ package: owner }: ScriptEntry): Style {
    return owner.isRoot ? 'gray' : (colors.get(owner.name) ?? 'gray')
  }

  /** 命中的字符加下划线。连着的一段一起上色：每次重画都走这里，逐个字符上色要多上千次调用 */
  function marked(text: string, positions: ReadonlySet<number>, styles: Style[]): string {
    if (positions.size === 0) return paint(styles, text)
    const runs: { text: string; isHit: boolean }[] = []
    for (const [index, char] of [...text].entries()) {
      const isHit = positions.has(index)
      const last = runs.at(-1)
      if (last?.isHit === isHit) last.text += char
      else runs.push({ text: char, isHit })
    }
    return runs
      .map((run) => paint(run.isHit ? [...styles, 'underline'] : styles, run.text))
      .join('')
  }
}

/**
 * 列表里写的包名：去掉 `@scope/`（`@ruleo/cli` → `cli`），offset 是去掉了几个字符。
 * 去掉以后和别的包重名时保留全名
 */
function displayNames(entries: ScriptEntry[]): Map<string, { text: string; offset: number }> {
  const names = [...new Set(entries.map((entry) => entry.package.name))]
  const counts = new Map<string, number>()
  for (const name of names) counts.set(shortName(name), (counts.get(shortName(name)) ?? 0) + 1)
  return new Map(
    names.map((name) => {
      const text = counts.get(shortName(name)) === 1 ? shortName(name) : name
      return [name, { text, offset: name.length - text.length }]
    }),
  )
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
  let used = 0
  for (const char of text) {
    used += width(char)
    if (used > room - 1) break
    kept += char
  }
  return `${kept}…`
}
