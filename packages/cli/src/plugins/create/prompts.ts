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

/** 取消和「不用」一样：升级已经做完了，不能因为这一问算失败 */
export async function shouldCopy(
  { terminal, signal }: PromptOptions,
  count: number,
): Promise<boolean> {
  const { confirm, isCancel } = await import('@clack/prompts')
  const answer = await confirm({
    message: `有 ${String(count)} 个文件冲突。把「交给 AI 处理」的那句话复制到剪贴板？`,
    active: '复制',
    inactive: '不用',
    input: terminal.input,
    output: terminal.output,
    signal,
  })
  return !isCancel(answer) && answer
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
