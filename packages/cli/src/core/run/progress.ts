/** 上下文的 `progress`：插件说现在在做哪一步，怎么画由 display.ts 管 */

import type { Row, Display } from '../display.ts'
import type { Progress } from '../../api/context.ts'

/** 一次只执行一条的命令：每一步自己一行，做完就拿掉，结果看最后的状态行 */
export function stepProgress(display: Display): Progress {
  return async (message, task, options) => {
    const row = display.add({ label: message, status: statusOf(options) })
    try {
      return await task((done, total) => {
        row.update({ label: withBar(message, done, total) })
      })
    } finally {
      row.remove()
    }
  }
}

/** 几条子命令一起跑：每条已经有自己的一行，步骤写在它后面；同时有几步时写最后开始的那一步 */
export function rowProgress(row: Row): Progress {
  const steps: { message: string; status: 'running' | 'waiting' }[] = []
  const show = (): void => {
    const current = steps.at(-1)
    row.update({ detail: current?.message, status: current?.status ?? 'running' })
  }
  return async (message, task, options) => {
    const step = { message, status: statusOf(options) }
    steps.push(step)
    show()
    try {
      return await task((done, total) => {
        step.message = withBar(message, done, total)
        show()
      })
    } finally {
      steps.splice(steps.indexOf(step), 1)
      show()
    }
  }
}

/** 进度条占几格 */
const BAR_WIDTH = 20

/** `正在查新版本 ━━━━━━━━──────────── 40/99 40%`；空的部分不用空格：显示时连着的空格会压成一个 */
function withBar(message: string, done: number, total: number): string {
  if (total <= 0) return message
  const finished = Math.min(total, Math.max(0, done))
  // 先乘后除：29 / 100 * 100 是 28.99…，取整会少 1
  const filled = Math.floor((finished * BAR_WIDTH) / total)
  const percent = Math.floor((finished * 100) / total)
  const bar = `${'━'.repeat(filled)}${'─'.repeat(BAR_WIDTH - filled)}`
  return `${message} ${bar} ${String(done)}/${String(total)} ${String(percent)}%`
}

function statusOf(options: Parameters<Progress>[2]): 'running' | 'waiting' {
  return options?.waiting === true ? 'waiting' : 'running'
}
