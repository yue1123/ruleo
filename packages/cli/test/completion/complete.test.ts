/**
 * `ruleo __complete`：补全脚本按下 Tab 时调用，按注册表给出候选。用测试插件 hello 的命令，
 * 内置命令只看有没有（它们的子命令、参数会增减）
 */

import { it, expect, describe } from 'vitest'

import { runCli } from '../../src/testing.ts'
import { project, HELLO_PROJECT } from '../helpers.ts'

const cwd = project(HELLO_PROJECT)

/** `line` 是 ruleo 后面敲的内容，以空格结尾时正在写的是一个空的词 */
async function complete(line: string): Promise<{ mode: string; values: string[] }> {
  const words = line.split(' ')
  const { stdout, exitCode } = await runCli(['__complete', ...words], { cwd })
  expect(exitCode).toBe(0)
  const [mode = '', ...lines] = stdout.trimEnd().split('\n')
  return {
    mode,
    values: lines.filter((each) => each !== '').map((each) => each.split('\t', 1)[0] ?? ''),
  }
}

async function values(line: string): Promise<string[]> {
  const completion = await complete(line)
  return completion.values
}

async function modeOf(line: string): Promise<string> {
  const completion = await complete(line)
  return completion.mode
}

describe('ruleo __complete', () => {
  it('命令名：内置的和项目插件的都有，按前缀筛', async () => {
    const all = await complete('')
    expect(all.mode).toBe('words')
    expect(all.values).toEqual(
      expect.arrayContaining(['check', 'completion', 'hello:greet', 'hello:sub']),
    )
    expect(await values('hello:s')).toEqual(['hello:sub'])
  })

  it('候选带着说明，用制表符隔开', async () => {
    const { stdout } = await runCli(['__complete', 'hello:g'], { cwd })
    expect(stdout).toBe('words\nhello:greet\t打个招呼\n')
  })

  it('命令名前面只补全局参数', async () => {
    expect(await values('--')).toEqual(['--help', '--json', '--patch', '--debug'])
    // 写在命令名前面的全局参数不影响认命令
    expect(await values('--json hello:sub ')).toEqual(['echo', 'pass'])
  })

  it('参数名：已经写了的不再给，可以写多次的照样给，--no- 开头时才给 --no-x', async () => {
    const options = await complete('hello:greet --')
    expect(options.values).toEqual([
      '--loud',
      '--times',
      '--tone',
      '--tag',
      '--from',
      '--help',
      '--json',
      '--patch',
      '--debug',
    ])
    const used = await complete('hello:greet --loud --tag a --json --')
    expect(used.values).toEqual([
      '--times',
      '--tone',
      '--tag',
      '--from',
      '--help',
      '--patch',
      '--debug',
    ])
    expect(await values('hello:greet --no-')).toEqual(['--no-loud'])
  })

  it('参数值：限定了取值的补那几个，两种写法都行；不限取值的交给 shell 补文件', async () => {
    expect(await values('hello:greet --tone ')).toEqual(['warm', 'cold'])
    expect(await values('hello:greet --tone=w')).toEqual(['--tone=warm'])
    expect(await modeOf('hello:greet --from ')).toBe('files')
    // 数字补不出来，也不当成文件
    expect(await complete('hello:greet --times ')).toEqual({ mode: 'words', values: [] })
  })

  it('位置参数交给 shell 补文件；写满了就不补', async () => {
    expect(await modeOf('hello:greet --from me ')).toBe('files')
    // others 是 variadic：写多少个都还有位置
    expect(await modeOf('hello:greet a b c ')).toBe('files')
    expect(await complete('hello:context ')).toEqual({ mode: 'words', values: [] })
    // `--` 之后都是位置参数，以 - 开头的也不补参数名
    expect(await modeOf('hello:greet -- --')).toBe('files')
  })

  it('原样转发的命令（i18n）：参数是别的工具的，不补 ruleo 的参数名，交给 shell 补文件', async () => {
    expect(await complete('i18n ')).toEqual({ mode: 'files', values: [] })
    expect(await complete('i18n check --')).toEqual({ mode: 'files', values: [] })
  })

  it('每次只执行一条的子命令：名字紧跟在命令名后面，之后补它自己的参数；没写名字时按默认的那条', async () => {
    expect(await values('hello:sub ')).toEqual(['echo', 'pass'])
    expect(await values('hello:sub echo --')).toContain('--word')
    expect(await values('hello:sub pass --')).not.toContain('--word')
    expect(await values('hello:sub --w')).toEqual(['--word'])
    // 子命令名已经写了，不再补名字
    expect(await complete('hello:sub pass ')).toEqual({ mode: 'words', values: [] })
  })

  it('一次可以执行几条的子命令：写在哪里都行，已经写了的不再给', async () => {
    expect(await values('hello:all ')).toEqual(['pass', 'issue'])
    expect(await values('hello:all pass ')).toEqual(['issue'])
  })

  it('命令名写的是别名时照样往下补；候选只给名字，不列别名', async () => {
    expect(await values('g ')).toEqual(['list', 'new'])
    expect(await values('td --')).toEqual(expect.arrayContaining(['--check', '--verbose']))
    expect(await modeOf('r ')).toBe('files')
    expect(await values('t')).not.toContain('td')
  })

  it('认不出的命令、子命令什么都不给，也不报错', async () => {
    expect(await complete('nope ')).toEqual({ mode: 'words', values: [] })
    expect(await complete('hello:sub nope --')).toEqual({ mode: 'words', values: [] })
  })

  it('项目配置读不了时只补内置命令，stderr 也不写', async () => {
    const broken = project({ 'ruleo.config.ts': 'export default {' })
    const { stdout, stderr, exitCode } = await runCli(['__complete', ''], { cwd: broken })
    expect(exitCode).toBe(0)
    expect(stderr).toBe('')
    expect(stdout).toContain('\ncheck\t')
    expect(stdout).not.toContain('hello:')
  })

  it('不在帮助里：它是给补全脚本用的', async () => {
    const { stdout } = await runCli(['--help'], { cwd })
    expect(stdout).not.toContain('__complete')
  })
})
