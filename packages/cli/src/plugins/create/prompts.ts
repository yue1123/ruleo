/**
 * 没写目录、模板时在终端里问。用 @clack/prompts：它管按键、画面和还原终端。
 * 只在有 `terminal` 时调用，而且不能放在 `progress` 里（画面会叠在一起）。取消（Esc、Ctrl+C）时返回 undefined
 */

import type { Template } from '@ruleo/templates'

import type { Terminal } from '../../index.ts'

interface PromptOptions {
  terminal: Terminal
  signal: AbortSignal
}

export async function askDirectory(
  { terminal, signal }: PromptOptions,
  /** 不合法时返回要显示的原因 */
  problem: (directory: string) => string | undefined,
): Promise<string | undefined> {
  const { text, isCancel } = await import('@clack/prompts')
  const answer = await text({
    message: '项目目录（目录名就是 package.json 的 name）',
    placeholder: 'my-app',
    validate: (value) =>
      value === undefined || value.trim() === '' ? '写一个目录名' : problem(value.trim()),
    input: terminal.input,
    output: terminal.output,
    signal,
  })
  return isCancel(answer) ? undefined : answer.trim()
}

export async function chooseTemplate(
  { terminal, signal }: PromptOptions,
  templates: readonly Template[],
): Promise<Template | undefined> {
  const { select, isCancel } = await import('@clack/prompts')
  const answer = await select({
    message: '选择模板',
    options: templates.map((template) => ({
      value: template,
      label: template.name,
      hint: template.description,
    })),
    input: terminal.input,
    output: terminal.output,
    signal,
  })
  return isCancel(answer) ? undefined : answer
}
