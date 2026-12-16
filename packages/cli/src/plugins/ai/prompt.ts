/**
 * 在终端里提问：勾选工具、确认。@clack/core 管按键和还原终端，画面自己画；执行到这里才加载。
 * 只在 `context.terminal` 有值时用（没有终端、agent、CI 里都没有），所以每个提问都要有等价的参数。
 */

import { styleText } from 'node:util'

import type { ToolId } from './tools.ts'
import type { AiContext } from './scopes.ts'
import type { Terminal } from '../../index.ts'

import { TOOLS } from './tools.ts'

type Paint = (format: Parameters<typeof styleText>[0], text: string) => string

function painter({ mode }: Pick<AiContext, 'mode'>): Paint {
  return (format, text) => (mode.color ? styleText(format, text, { validateStream: false }) : text)
}

/** 按 Ctrl+D 时 readline 会自己关掉并暂停输入，clack 不知道，会一直等下去：按取消处理，和 Esc 一样收尾 */
function cancelOnEnd(
  prompt: { on: (event: 'key', listener: () => void) => void; state: string },
  { input }: Terminal,
): void {
  prompt.on('key', () => {
    if (input.isPaused()) prompt.state = 'cancel'
  })
}

/** 问是或否，默认否；取消时是 undefined */
export async function confirm(
  question: string,
  context: Pick<AiContext, 'mode' | 'signal'>,
  terminal: Terminal,
): Promise<boolean | undefined> {
  const { isCancel, ConfirmPrompt } = await import('@clack/core')
  const paint = painter(context)
  const prompt = new ConfirmPrompt({
    input: terminal.input,
    output: terminal.output,
    signal: context.signal,
    active: '是',
    inactive: '否',
    initialValue: false,
    render() {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- clack 经 this 给出状态
      const { value, state } = this
      if (state === 'cancel') return ''
      if (state === 'submit') return `${question} ${value === true ? '是' : '否'}`
      const choice = (label: string, isChosen: boolean) =>
        isChosen ? paint('cyan', `● ${label}`) : `○ ${label}`
      return `${question}  ${choice('是', value === true)}  ${choice('否', value !== true)}  ${paint('dim', 'y 是  ·  n 否  ·  ⏎ 确定  ·  esc 取消')}`
    },
  })
  cancelOnEnd(prompt, terminal)
  const answer = await prompt.prompt()
  return answer === undefined || isCancel(answer) ? undefined : answer
}

/** 勾选要卸载的工具，默认全选；取消时是 undefined */
export async function pickTools(
  tools: ToolId[],
  context: Pick<AiContext, 'mode' | 'signal'>,
  terminal: Terminal,
): Promise<ToolId[] | undefined> {
  const { MultiSelectPrompt, isCancel } = await import('@clack/core')
  const paint = painter(context)
  const width = Math.max(...tools.map((tool) => TOOLS[tool].label.length))
  const prompt = new MultiSelectPrompt<{ value: ToolId }>({
    input: terminal.input,
    output: terminal.output,
    signal: context.signal,
    options: tools.map((value) => ({ value })),
    initialValues: tools,
    required: false,
    validate: (value) =>
      value === undefined || value.length === 0 ? '至少选一个，不卸载就按 Esc' : undefined,
    render() {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- clack 经 this 给出状态
      const { cursor, value = [], state, error } = this
      if (state === 'cancel') return ''
      if (state === 'submit') {
        return `卸载 ${value.map((tool) => TOOLS[tool].label).join('、')}`
      }
      const rows = tools.map((tool, index) => {
        const box = value.includes(tool) ? paint('green', '◼') : '◻'
        const label = TOOLS[tool].label.padEnd(width)
        const isFocused = index === cursor
        return `${isFocused ? paint('cyan', '❯') : ' '} ${box} ${isFocused ? paint('bold', label) : label}  ${paint('dim', `--tool ${tool}`)}`
      })
      return [
        '卸载哪些工具？其他工具不受影响；全选会连同 ruleo 的数据一起删掉',
        '',
        ...rows,
        '',
        state === 'error'
          ? paint('red', error)
          : paint('dim', '↑↓ 移动  ·  空格 勾选  ·  a 全选  ·  ⏎ 卸载  ·  esc 取消'),
      ].join('\n')
    },
  })
  cancelOnEnd(prompt, terminal)
  const chosen = await prompt.prompt()
  return chosen === undefined || isCancel(chosen) ? undefined : chosen
}
