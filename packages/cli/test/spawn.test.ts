/** 起子进程的共用部分。Windows 的命令行只拼字符串，在哪个平台都能测（真的在 Windows 上起进程没有覆盖） */

import { it, expect, describe } from 'vitest'

import { windowsTarget, childExitCode } from '../src/spawn.ts'

const ENV = {
  Path: String.raw`C:\Windows;C:\pnpm`,
  PATHEXT: '.COM;.EXE;.BAT;.CMD',
  ComSpec: 'cmd.exe',
}

function target(parameters: string[], files: string[] = [String.raw`C:\pnpm\pnpm.CMD`]) {
  return windowsTarget('pnpm', parameters, ENV, (file) => files.includes(file))
}

describe('windowsTarget', () => {
  it('.cmd 交给 cmd.exe，参数加引号、特殊字符转义两次', () => {
    expect(target(['run', 'dev', 'a b', 'x&y', '50%'])).toEqual({
      command: 'cmd.exe',
      parameters: [
        '/d',
        '/s',
        '/c',
        String.raw`"C:\pnpm\pnpm.CMD ^^^"run^^^" ^^^"dev^^^" ^^^"a^^^ b^^^" ^^^"x^^^&y^^^" ^^^"50^^^%^^^""`,
      ],
      windowsVerbatimArguments: true,
    })
  })

  it('参数里的引号和结尾的反斜杠按 Windows 的规矩写', () => {
    const line = target(['say "hi"', String.raw`dir\ `.trim()]).parameters.at(-1)
    expect(line).toContain(String.raw`^^^"say^^^ \^^^"hi\^^^"^^^"`)
    expect(line).toContain(String.raw`^^^"dir\\^^^"`)
  })

  it('找到的是 .exe 时直接起，不经 cmd.exe', () => {
    expect(target(['-v'], [String.raw`C:\pnpm\pnpm.EXE`])).toEqual({
      command: String.raw`C:\pnpm\pnpm.EXE`,
      parameters: ['-v'],
      windowsVerbatimArguments: false,
    })
  })

  it('名字里带点、但不是可执行的扩展名：照样按 PATHEXT 补上', () => {
    const file = String.raw`C:\py\python3.11.EXE`
    const find = (command: string) =>
      windowsTarget(command, [], { PATH: String.raw`C:\py` }, (candidate) => candidate === file)
    expect(find('python3.11').command).toBe(file)
    // 已经写了扩展名的按写的找
    expect(find('python3.11.EXE').command).toBe(file)
  })

  it('PATH 里的目录可以带引号', () => {
    const file = String.raw`C:\Program Files\node\node.EXE`
    const environment = { PATH: String.raw`C:\Windows;"C:\Program Files\node"` }
    expect(windowsTarget('node', [], environment, (candidate) => candidate === file).command).toBe(
      file,
    )
  })

  it('PATH 里找不到时报 ENOENT，和别的平台一样', () => {
    expect(() => target(['run'], [])).toThrow(expect.objectContaining({ code: 'ENOENT' }))
  })
})

/* eslint-disable unicorn/no-null -- 子进程的 close 事件给的就是 null */
describe('childExitCode', () => {
  it('有退出码用退出码，被信号结束时是 128 + 信号编号', () => {
    expect(childExitCode(3, null)).toBe(3)
    expect(childExitCode(null, 'SIGINT')).toBe(130)
    expect(childExitCode(null, 'SIGTERM')).toBe(143)
  })
})
/* eslint-enable unicorn/no-null -- 只在这一段 */
