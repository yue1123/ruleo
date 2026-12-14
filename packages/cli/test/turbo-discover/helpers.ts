/**
 * turbo-discover 插件的测试共用：不起临时仓库、直接判断一个脚本。
 * 要真实运行发现程序时，用 test/helpers.ts 的 workspace 建临时仓库。
 */

import type { ScriptContext } from '../../src/plugins/turbo-discover/classify.ts'
import type { TsconfigInspection } from '../../src/plugins/turbo-discover/tools.ts'
import type { Category, Classification } from '../../src/plugins/turbo-discover/types.ts'

import { classifyScript } from '../../src/plugins/turbo-discover/classify.ts'

/**
 * 不起临时仓库，直接判断一个脚本：`command` 写进名为 `script` 的脚本，
 * tsc 的设置由 `tsconfig` 模拟。
 */
export function classify(
  command: string,
  {
    script = 'task',
    scripts = {},
    tsconfig = { noEmit: true },
    ...rest
  }: Partial<Omit<ScriptContext, 'inspectTsconfig'>> & {
    script?: string
    tsconfig?: TsconfigInspection
  } = {},
): Promise<Classification> {
  return classifyScript(script, {
    inspectTsconfig: () => Promise.resolve(tsconfig),
    scriptOverrides: {},
    scripts: { [script]: command, ...scripts },
    toolOverrides: {},
    ...rest,
  })
}

/** 只看类别 */
export async function categoryOf(
  command: string,
  options: Parameters<typeof classify>[1] = {},
): Promise<Category> {
  const { category } = await classify(command, options)
  return category
}
