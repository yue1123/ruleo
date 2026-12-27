/**
 * 在浏览器里打开地址：起系统自带的命令，异步等它结束（`progress` 里不能用同步的子进程）。
 * 插件的选项可以换掉它（测试里不能真的打开浏览器），默认是这里的实现。
 */

import { spawn } from 'node:child_process'

/** 打不开（没有图形界面、命令不存在）时是 `unavailable`，由调用方把地址给人 */
export type Open = (url: string) => Promise<'opened' | 'unavailable'>

/** Windows 上不经过 cmd：地址里的 & 会被它当成命令的分隔 */
function openCommand(url: string): [string, string[]] {
  if (process.platform === 'darwin') return ['open', [url]]
  if (process.platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]]
  return ['xdg-open', [url]]
}

/**
 * 等多久看命令有没有失败：没有图形界面时 xdg-open 马上以非 0 退出；
 * 有的 xdg-open 要等浏览器关掉才退出，过了这段时间还在运行就算打开了，不再等它
 */
const OPEN_GRACE_MS = 1500

export const openInBrowser: Open = (url) => {
  const [command, parameters] = openCommand(url)
  return new Promise((resolve) => {
    const child = spawn(command, parameters, { stdio: 'ignore', detached: true })
    const timer = setTimeout(() => {
      child.unref()
      resolve('opened')
    }, OPEN_GRACE_MS)
    const settle = (outcome: 'opened' | 'unavailable'): void => {
      clearTimeout(timer)
      resolve(outcome)
    }
    child.on('error', () => {
      settle('unavailable')
    })
    child.on('exit', (code) => {
      settle(code === 0 ? 'opened' : 'unavailable')
    })
  })
}
