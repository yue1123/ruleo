import { it, expect, describe } from 'vitest'

import { parseScript } from '../../src/plugins/turbo-discover/shell.ts'

function argvOf(script: string) {
  const parsed = parseScript(script)
  if ('error' in parsed) throw new Error(parsed.error)
  return parsed.segments.map((segment) => segment.argv)
}

describe('parseScript', () => {
  it('按 && || ; | & 分段', () => {
    expect(argvOf('a 1 && b || c; d | e & f')).toEqual([
      ['a', '1'],
      ['b'],
      ['c'],
      ['d'],
      ['e'],
      ['f'],
    ])
  })

  it('去掉引号和转义，引号里的分隔符不算', () => {
    expect(argvOf(String.raw`oxlint --ignore-pattern 'test/**' && echo "a && b" x\ y`)).toEqual([
      ['oxlint', '--ignore-pattern', 'test/**'],
      ['echo', 'a && b', 'x y'],
    ])
  })

  it('记录写到文件的重定向，/dev/null 和文件描述符不算', () => {
    const parsed = parseScript(
      'tsc --showConfig > out.json 2>&1 && a 2>/dev/null && b >> log.txt < in.txt',
    )
    expect(parsed).toEqual({
      segments: [
        { argv: ['tsc', '--showConfig'], redirects: ['out.json'] },
        { argv: ['a'], redirects: [] },
        { argv: ['b'], redirects: ['log.txt'] },
      ],
    })
  })

  it('&> 把输出都写到文件，不是放到后台运行', () => {
    expect(parseScript('vitest run &> out.log && a &>> all.log && b &> /dev/null & c')).toEqual({
      segments: [
        { argv: ['vitest', 'run'], redirects: ['out.log'] },
        { argv: ['a'], redirects: ['all.log'] },
        { argv: ['b'], redirects: [] },
        { argv: ['c'], redirects: [] },
      ],
    })
  })

  it('紧贴参数的数字属于参数，不是文件描述符（与 shell 一致）', () => {
    expect(parseScript('vite --port 3000 a2>b')).toEqual({
      segments: [{ argv: ['vite', '--port', '3000', 'a2'], redirects: ['b'] }],
    })
  })

  it.each([
    ['echo $(date)', '命令替换'],
    ['echo `date`', '命令替换'],
    ['(cd a && b)', '子 shell'],
    ["echo 'a", '引号没有闭合'],
  ])('认不出的写法 %s 报告「%s」', (script, error) => {
    expect(parseScript(script)).toEqual({ error: expect.stringContaining(error) })
  })
})
