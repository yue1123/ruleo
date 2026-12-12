/**
 * 插件运行期间，`console.log` / `info` / `debug` 改写到 stderr：stdout 只放内核输出的那一份结果，
 * 插件随手打的一行日志会让 `--json` 的输出不再是合法的 JSON。
 * 管不到的：插件直接写 `process.stdout`，或让子进程继承 stdout。
 */

/* eslint-disable no-console -- 这个模块就是用来接管 console 的 */

import { format } from 'node:util'

const METHODS = ['log', 'info', 'debug'] as const

/** 进程里可能同时有几次运行（测试），最外层的那次负责改写和还原 */
const state = { depth: 0 }

export async function withConsoleOnStderr<Value>(
  write: (text: string) => void,
  task: () => Promise<Value>,
): Promise<Value> {
  if (state.depth > 0) return task()
  const original = METHODS.map((method) => [method, console[method]] as const)
  for (const method of METHODS) {
    console[method] = (...values: unknown[]) => {
      write(`${format(...values)}\n`)
    }
  }
  state.depth += 1
  try {
    return await task()
  } finally {
    state.depth -= 1
    for (const [method, implementation] of original) console[method] = implementation
  }
}
