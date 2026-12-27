/**
 * 复制到剪贴板：起系统自带的命令，异步等它结束。用它的插件要能换掉这个实现（测试里不能真的改剪贴板）。
 */

import { spawn } from 'node:child_process'

import type { Terminal } from './context.ts'

/** 复制成功时说明是怎么复制的；都不行时是 undefined */
export type Copy = (
  text: string,
  environment: {
    terminal: Terminal | undefined
    env: Readonly<Record<string, string | undefined>>
  },
) => Promise<'command' | 'terminal' | undefined>

/** 一条复制命令：命令、参数，和要写进它的字节 */
type ClipboardCommand = [command: string, parameters: string[], input: Buffer]

/** 每个系统按顺序试的命令：前一个没装或失败时用后一个 */
function clipboardCommands(
  text: string,
  environment: Readonly<Record<string, string | undefined>>,
): ClipboardCommand[] {
  const utf8 = Buffer.from(text, 'utf8')
  if (process.platform === 'darwin') return [['pbcopy', [], utf8]]
  // clip 按控制台的代码页读 UTF-8，中文会乱码；带 BOM 的 UTF-16LE 它认得
  if (process.platform === 'win32') {
    return [['clip', [], Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])]]
  }
  const wayland: ClipboardCommand[] =
    environment.WAYLAND_DISPLAY === undefined ? [] : [['wl-copy', [], utf8]]
  return [
    ...wayland,
    ['xclip', ['-selection', 'clipboard'], utf8],
    ['xsel', ['--clipboard', '--input'], utf8],
  ]
}

export const copyToClipboard: Copy = async (text, { terminal, env }) => {
  for (const [command, parameters, input] of clipboardCommands(text, env)) {
    // 有意一个一个试：前一个成功了就不用再起后面的
    if (await wasPipedInto(command, parameters, input)) return 'command'
  }
  // 都没有（如 ssh 登录的服务器上）：用 OSC 52 让终端自己放进剪贴板。终端不支持时什么也不会发生，所以不算确定成功
  if (terminal === undefined) return
  const encoded = Buffer.from(text, 'utf8').toString('base64')
  terminal.output.write(`\u{1B}]52;c;${encoded}\u{7}`)
  return 'terminal'
}

function wasPipedInto(command: string, parameters: string[], input: Buffer): Promise<boolean> {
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
