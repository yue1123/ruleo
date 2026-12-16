/**
 * 从加载配置到执行完，`console` 里写到 stdout 的几个方法改写到 stderr：stdout 只放内核输出的那一份结果，
 * 插件随手打的一行日志会让 `--json` 的输出不再是合法的 JSON。
 * 管不到的：插件直接写 `process.stdout`，或让子进程继承 stdout。
 */

/* eslint-disable no-console -- 这个模块就是用来接管 console 的 */

import { format, inspect } from 'node:util'

/** table、group、count、time 这些都经过 log，不用另外改写；dir 和 dirxml 直接写 stdout */
const METHODS = ['log', 'info', 'debug', 'dirxml', 'dir'] as const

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
  // dir 的第二个参数是 inspect 的选项，不是另一个要打印的值
  console.dir = (value: unknown, options?: object) => {
    write(`${inspect(value, { customInspect: false, ...options })}\n`)
  }
  state.depth += 1
  try {
    return await task()
  } finally {
    state.depth -= 1
    for (const [method, implementation] of original) console[method] = implementation
  }
}
