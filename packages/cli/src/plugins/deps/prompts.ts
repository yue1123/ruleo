/** 没写名字时在终端里选。取消（Esc、Ctrl+C）时返回 undefined */

import type { Terminal } from '../../index.ts'

export interface Choice {
  name: string
  label: string
  hint?: string
  /** 一开始就勾上 */
  selected: boolean
}

export async function chooseNames(
  message: string,
  choices: readonly Choice[],
  { terminal, signal }: { terminal: Terminal; signal: AbortSignal },
): Promise<Set<string> | undefined> {
  const { isCancel, multiselect } = await import('@clack/prompts')
  const answer = await multiselect({
    message: `${message}（空格勾选，a 全选，回车确定）`,
    options: choices.map(({ name, label, hint }) => ({
      value: name,
      label,
      ...(hint !== undefined && { hint }),
    })),
    initialValues: choices.filter(({ selected }) => selected).map(({ name }) => name),
    required: false,
    input: terminal.input,
    output: terminal.output,
    signal,
  })
  return isCancel(answer) ? undefined : new Set(answer)
}
