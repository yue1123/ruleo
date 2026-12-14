/** Windows 上起 .cmd 的命令行：只拼字符串，在哪个平台都能测（真的在 Windows 上起进程没有覆盖） */

import { it, expect, describe } from 'vitest'

import { windowsTarget } from '../src/windows.ts'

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

  it('PATH 里找不到时报 ENOENT，和别的平台一样', () => {
    expect(() => target(['run'], [])).toThrow(expect.objectContaining({ code: 'ENOENT' }))
  })
})
