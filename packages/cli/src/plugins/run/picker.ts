/**
 * 选择列表：@clack/prompts 的 autocomplete。clack 管按键、画面和还原终端，排序用 search.ts 的 rank，
 * 上色用 color.ts。clack 执行到这里才加载（约 15 ms），`ruleo run --json`、`--help` 都不加载。
 */

import type { Option } from '@clack/prompts'

import type { Style } from './color.ts'
import type { Terminal } from '../../index.ts'
import type { Ranked, ScriptEntry } from './search.ts'

import { rank } from './search.ts'
import { painter, packageColor } from './color.ts'

export interface PickOptions {
  terminal: Terminal
  /** 搜索框里预先填好的词 */
  query: string
  /** 当前目录所在的包名：它的脚本排前面 */
  currentPackage: string | undefined
  /** 进程被终止时取消 */
  signal: AbortSignal
}

/** 选中的脚本；取消时是 undefined */
export async function pickScript(
  entries: ScriptEntry[],
  { terminal, query, currentPackage, signal }: PickOptions,
): Promise<ScriptEntry | undefined> {
  const { autocomplete, isCancel } = await import('@clack/prompts')
  const label = labeler(entries, terminal.output)
  // clack 每画一次都取一遍 options，换了搜索词才重新排。新排出的 Ranked 都是新对象，clack 找不到原来的
  // 焦点，就停在第一个（最匹配的）上；沿用旧对象的话，焦点会留在上一次的第一个上
  let ranked: { query: string; options: Option<Ranked>[] } | undefined
  const chosen = await autocomplete<Ranked>({
    message: '运行哪个脚本',
    input: terminal.input,
    output: terminal.output,
    signal,
    maxItems: 10,
    initialUserInput: query,
    options() {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- clack 只经 this 给出搜索框里的字
      const { userInput } = this
      if (ranked?.query !== userInput) {
        const options = rank(entries, userInput, currentPackage).map((row) => ({
          value: row,
          label: label(row),
        }))
        ranked = { query: userInput, options }
      }
      return ranked.options
    },
    // options 只剩匹配的；不写的话 clack 还会按 label 的子串再筛一遍
    filter: () => true,
    // 没有匹配时回车，clack 会返回 undefined：报错让列表留着
    validate: (value) => (value === undefined ? '没有匹配的脚本' : undefined),
  })
  return isCancel(chosen) ? undefined : chosen.entry
}

/**
 * 一行：包名（每个包一种颜色）、脚本名（粗体）、命令原文（暗色），匹配到的字符加下划线。
 * 命令放不下就截断、补 …：clack 会把长行折到下一行，折下来的那行不对齐
 */
function labeler(entries: ScriptEntry[], output: NodeJS.WriteStream): (row: Ranked) => string {
  const paint = painter(output)
  const packageWidth = Math.max(...entries.map((entry) => entry.package.name.length)) + 2
  const scriptWidth = Math.max(...entries.map((entry) => entry.script.length)) + 2
  // clack 在每行前面画「│  ● 」占 5 列；再少用一列，写满一行时有的终端会自动换行
  const commandWidth = (output.columns || 80) - 6 - packageWidth - scriptWidth
  return ({ entry: { package: owner, script, command }, highlights }) =>
    [
      marked(owner.name.padEnd(packageWidth), highlights.package, [packageColor(owner.name)]),
      marked(script.padEnd(scriptWidth), highlights.script, ['bold']),
      paint(['dim'], truncate(command.replaceAll(/\s+/gu, ' '), commandWidth)),
    ].join('')

  function marked(text: string, positions: ReadonlySet<number>, styles: Style[]): string {
    return [...text]
      .map((char, index) => paint(positions.has(index) ? [...styles, 'underline'] : styles, char))
      .join('')
  }
}

function truncate(text: string, width: number): string {
  const chars = [...text]
  return chars.length <= width ? text : `${chars.slice(0, Math.max(width - 1, 0)).join('')}…`
}
