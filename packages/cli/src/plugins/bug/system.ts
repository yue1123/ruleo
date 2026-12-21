/**
 * 复制到剪贴板、在浏览器里打开地址：起系统自带的命令，异步等它结束（`progress` 里不能用同步的子进程）。
 * 插件的选项可以换掉这两样（测试里不能真的打开浏览器、改剪贴板），默认是这里的实现。
 */

import { spawn } from 'node:child_process'

import type { Terminal } from '../../index.ts'

/** 复制成功时说明是怎么复制的；都不行时是 undefined */
export type Copy = (
  text: string,
  environment: {
    terminal: Terminal | undefined
    env: Readonly<Record<string, string | undefined>>
  },
) => Promise<'command' | 'terminal' | undefined>

/** 打不开（没有图形界面、命令不存在）时是 `unavailable`，由调用方把地址给人 */
export type Open = (url: string) => Promise<'opened' | 'unavailable'>

/** 每个系统按顺序试的命令：前一个没装或失败时用后一个 */
function clipboardCommands(
  environment: Readonly<Record<string, string | undefined>>,
): [string, string[]][] {
  if (process.platform === 'darwin') return [['pbcopy', []]]
  if (process.platform === 'win32') return [['clip', []]]
  const wayland: [string, string[]][] =
    environment.WAYLAND_DISPLAY === undefined ? [] : [['wl-copy', []]]
  return [...wayland, ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
}

export const copyToClipboard: Copy = async (text, { terminal, env }) => {
  for (const [command, parameters] of clipboardCommands(env)) {
    // 有意一个一个试：前一个成功了就不用再起后面的
    if (await wasPipedInto(command, parameters, text)) return 'command'
  }
  // 都没有（如 ssh 登录的服务器上）：用 OSC 52 让终端自己放进剪贴板。终端不支持时什么也不会发生，所以不算确定成功
  if (terminal === undefined) return
  const encoded = Buffer.from(text, 'utf8').toString('base64')
  terminal.output.write(`\u{1B}]52;c;${encoded}\u{7}`)
  return 'terminal'
}

function wasPipedInto(command: string, parameters: string[], input: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, parameters, { stdio: ['pipe', 'ignore', 'ignore'] })
    child.on('error', () => {
      resolve(false)
    })
    child.on('close', (code) => {
      resolve(code === 0)
    })
    child.stdin.on('error', () => {
      // 命令起不来时写入会失败，结果由上面的 error 给
    })
    child.stdin.end(input)
  })
}

/** Windows 上不经过 cmd：地址里的 & 会被它当成命令的分隔 */
function openCommand(url: string): [string, string[]] {
  if (process.platform === 'darwin') return ['open', [url]]
  if (process.platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]]
  return ['xdg-open', [url]]
}

export const openInBrowser: Open = (url) => {
  const [command, parameters] = openCommand(url)
  return new Promise((resolve) => {
    // 起来了就算打开了，不等它结束：有的 xdg-open 要等浏览器关掉才退出，等它的话 ruleo 也退不了
    const child = spawn(command, parameters, { stdio: 'ignore', detached: true })
    child.on('error', () => {
      resolve('unavailable')
    })
    child.on('spawn', () => {
      child.unref()
      resolve('opened')
    })
  })
}
