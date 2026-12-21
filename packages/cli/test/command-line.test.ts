/** 参数解析的纯函数：不读配置、不执行，直接拿声明和 argv 调用 */

import { it, expect, describe } from 'vitest'

import type { Plugin } from '../src/index.ts'

import { closest } from '../src/api/suggest.ts'
import { CliError } from '../src/core/errors.ts'
import { createRegistry } from '../src/core/registry/create.ts'
import { parseCommandLine } from '../src/core/command-line/parse.ts'
import { split, peekGlobalFlags, splitSubcommand } from '../src/core/command-line/split.ts'

const load = (): Promise<unknown> => Promise.resolve({ run: () => ({ ok: true }) })

const PLUGIN: Plugin = {
  name: 'p',
  apiVersion: 1,
  commands: {
    build: {
      description: '构建',
      args: {
        positionals: [
          { name: 'target', description: '目标', required: true },
          { name: 'extra', description: '其他' },
        ],
        options: {
          watch: { type: 'boolean', short: 'w', description: '监听' },
          verbose: { type: 'boolean', short: 'v', description: '详细' },
          out: { type: 'string', short: 'o', description: '输出目录' },
          jobs: { type: 'number', description: '并发数' },
          env: { type: 'string', multiple: true, description: '环境变量' },
          mode: { type: 'string', choices: ['dev', 'prod'], default: 'dev', description: '模式' },
        },
      },
      run: load,
    },
    copy: {
      description: '复制',
      args: {
        positionals: [
          { name: 'from', description: '从哪里', required: true },
          { name: 'to', description: '到哪里', required: true },
          { name: 'files', description: '哪些文件', variadic: true },
        ],
      },
      run: load,
    },
    // 一次可以执行几条
    lint: {
      description: '检查',
      multiple: true,
      args: {
        options: {
          changed: { type: 'boolean', short: 'c', description: '只看改动' },
          level: { type: 'string', description: '级别' },
        },
      },
      subcommands: { css: { description: 'CSS', run: load }, js: { description: 'JS', run: load } },
    },
    ai: {
      description: 'AI 配置',
      default: 'status',
      subcommands: {
        pull: {
          description: '拉取',
          args: {
            positionals: [{ name: 'source', description: '从哪里拉' }],
            options: {
              force: { type: 'boolean', short: 'f', description: '强制' },
              tool: { type: 'string', multiple: true, description: '给哪些工具' },
            },
          },
          run: load,
        },
        status: {
          description: '状态',
          args: {
            options: {
              verbose: { type: 'boolean', description: '详细' },
              scope: { type: 'string', description: '范围' },
            },
          },
          run: load,
        },
      },
    },
    // 默认的子命令带位置参数
    open: {
      description: '打开',
      default: 'file',
      subcommands: {
        file: {
          description: '文件',
          args: {
            positionals: [{ name: 'path', description: '哪个文件' }],
            options: { line: { type: 'number', description: '第几行' } },
          },
          run: load,
        },
        recent: { description: '最近的', run: load },
      },
    },
    // 没有默认的子命令
    tool: {
      description: '工具',
      subcommands: {
        a: {
          description: 'A',
          args: { options: { x: { type: 'boolean', description: 'X' } } },
          run: load,
        },
        b: { description: 'B', run: load },
      },
    },
    // 两条子命令用了同一个简写，一个带值、一个是开关
    sync: {
      description: '同步',
      default: 'status',
      subcommands: {
        pull: {
          description: '拉取',
          args: { options: { skip: { type: 'boolean', short: 's', description: '跳过' } } },
          run: load,
        },
        status: {
          description: '状态',
          args: { options: { scope: { type: 'string', short: 's', description: '范围' } } },
          run: load,
        },
      },
    },
    // 命令名后面的词原样交给 run
    forward: {
      description: '转发',
      passthrough: true,
      args: { positionals: [{ name: 'args', description: '转发的参数', variadic: true }] },
      run: load,
    },
    add: {
      description: '加回来',
      args: {
        options: {
          tool: {
            type: 'string',
            multiple: true,
            required: true,
            choices: ['vim', 'code'],
            description: '哪些工具',
          },
        },
      },
      run: load,
    },
  },
}
const registry = createRegistry([PLUGIN])

function parse(...argv: string[]): ReturnType<typeof parseCommandLine> {
  return parseCommandLine(argv, registry)
}

/** 解析出错时的报错 */
function failure(...argv: string[]): { code: string; message: string } {
  try {
    parse(...argv)
  } catch (error) {
    if (error instanceof CliError) return { code: error.code, message: error.message }
    throw error
  }
  return { code: '没有报错', message: '' }
}

/** 解析出错时的 code */
function codeOf(...argv: string[]): string {
  return failure(...argv).code
}

describe('split：找出命令名', () => {
  it.each([
    [[], { command: undefined, rest: [], json: false }],
    [['--json'], { command: undefined, rest: [], json: true }],
    [['build', 'a', '--json'], { command: 'build', rest: ['a', '--json'], json: false }],
    [['--json', '-h', 'build', 'a'], { command: 'build', rest: ['a'], json: true }],
    // 命令名之后原样留着，哪怕看起来像全局参数或另一个命令
    [
      ['build', 'lint', '--', '--json'],
      { command: 'build', rest: ['lint', '--', '--json'], json: false },
    ],
  ])('%j', (argv, expected) => {
    const { flags, command, rest } = split(argv)
    expect({ command, rest, json: flags.json }).toEqual(expected)
  })

  it('命令名前面只认全局参数：不去猜别的参数带不带值', () => {
    expect(codeOf('--out', 'build', 'a')).toBe('OPTION_BEFORE_COMMAND')
    expect(codeOf('--json=1', 'build')).toBe('OPTION_BEFORE_COMMAND')
    expect(codeOf('--', 'build')).toBe('OPTION_BEFORE_COMMAND')
  })

  it('全局参数带了值：说明它是开关，不说成「没有这个参数」', () => {
    expect(failure('--json=1', 'build').message).toMatch(/^--json 是开关，不带值：直接写 --json/u)
  })

  it('后面没有命令名时不建议「写到命令名后面」：照做一样报错', () => {
    for (const word of ['--version', '-v']) {
      const { code, message } = failure(word)
      expect(code).toBe('OPTION_BEFORE_COMMAND')
      expect(message).toMatch(new RegExp(`^没有 ${word} 这个全局参数`, 'u'))
      expect(message).not.toContain('写到命令名后面')
    }
  })

  it('peekGlobalFlags 不解析，只看 -- 之前有没有写', () => {
    expect(peekGlobalFlags(['nope', '--json', '--', '--debug'])).toEqual({
      help: false,
      json: true,
      patch: false,
      debug: false,
    })
  })
})

describe('参数的值', () => {
  const values = (...argv: string[]): unknown => {
    const invocation = parse('build', ...argv)
    return invocation.kind === 'run' ? invocation.args : invocation.kind
  }

  it.each([
    [['a'], { target: 'a', extra: undefined, env: [], mode: 'dev' }],
    [['a', 'b'], { target: 'a', extra: 'b', env: [], mode: 'dev' }],
    [['a', '--watch'], { target: 'a', watch: true }],
    [['a', '--no-watch'], { target: 'a', watch: false }],
    // 简写可以连写，最后一个可以带值
    [['a', '-wv'], { watch: true, verbose: true }],
    [['a', '-wo', 'dist'], { watch: true, out: 'dist' }],
    [['a', '-odist'], { out: 'dist' }],
    [['a', '--out=dist'], { out: 'dist' }],
    [['a', '--out', ''], { out: '' }],
    // 用 = 连着写的值可以以 - 开头；单独一个 - 也是值
    [['a', '--out=--x'], { out: '--x' }],
    [['a', '--out', '-'], { out: '-' }],
    [['a', '--jobs', '4'], { jobs: 4 }],
    [['a', '--jobs', '-1'], { jobs: -1 }],
    [['a', '--jobs=1.5'], { jobs: 1.5 }],
    [['a', '--env', 'A=1', '--env=B=2'], { env: ['A=1', 'B=2'] }],
    [['a', '--mode', 'prod'], { mode: 'prod' }],
    // 同一个参数写两次，后面的生效
    [['a', '--out', 'x', '--out', 'y'], { out: 'y' }],
    [['--watch', 'a', '--', '--b'], { target: 'a', extra: '--b', watch: true }],
  ])('%j', (argv, expected) => {
    expect(values(...argv)).toMatchObject(expected)
  })

  it.each([
    [['a', '--nope'], 'UNKNOWN_OPTION'],
    [['a', '-x'], 'UNKNOWN_OPTION'],
    // 名字恰好是对象自带的成员
    [['a', '--constructor'], 'UNKNOWN_OPTION'],
    [['a', '--toString'], 'UNKNOWN_OPTION'],
    [['a', '--no-out'], 'UNKNOWN_OPTION'],
    [['a', '--out'], 'MISSING_VALUE'],
    [['a', '--out', '--watch'], 'MISSING_VALUE'],
    [['a', '--out', '--'], 'MISSING_VALUE'],
    [['a', '--watch=true'], 'UNEXPECTED_VALUE'],
    [['a', '--jobs', 'many'], 'INVALID_NUMBER'],
    [['a', '--jobs='], 'INVALID_NUMBER'],
    [['a', '--jobs', 'Infinity'], 'INVALID_NUMBER'],
    [['a', '--mode', 'test'], 'INVALID_CHOICE'],
    [[], 'MISSING_ARGUMENT'],
    [['a', 'b', 'c'], 'UNEXPECTED_ARGUMENT'],
  ])('%j → %s', (argv, code) => {
    expect(codeOf('build', ...argv)).toBe(code)
  })

  it('漏写一个横杠的长参数：里面有 h 也不当成 -h，按整个词猜想写的是哪个', () => {
    expect(failure('lint', '-changed')).toEqual({
      code: 'UNKNOWN_OPTION',
      message:
        'lint 没有 -changed 这个参数，你是不是想写 --changed：运行 pnpm ruleo lint --help 查看用法。',
    })
    expect(failure('build', 'a', '-patch').message).toContain('你是不是想写 --patch')
    // 猜不出来时说的是认不出的那个字母
    expect(failure('build', 'a', '-wxh').message).toContain('build 没有 -x 这个参数')
    // 组里的字母都认得时照常：连写的 -h 还是看帮助
    expect(parse('build', '-wh')).toMatchObject({ kind: 'help' })
    expect(parse('lint', '-changed', '--help')).toMatchObject({ kind: 'help' })
  })

  it('必填、可以写多次的参数：一次都没写时报缺参数，列出可选值', () => {
    expect(failure('add')).toEqual({
      code: 'MISSING_OPTION',
      message: '缺少参数 --tool：pnpm ruleo add --tool <值>（哪些工具），可选值：vim、code。',
    })
    expect(chosen('add', '--tool', 'vim')).toEqual({ selected: ['add'], args: { tool: ['vim'] } })
  })

  it('缺少位置参数时写出全部必填的位置参数，不只写缺的那一个', () => {
    const usage = 'pnpm ruleo copy <from> <to>'
    expect(failure('copy').message).toBe(`缺少位置参数 <from>：${usage}（从哪里）。`)
    expect(failure('copy', 'a').message).toBe(`缺少位置参数 <to>：${usage}（到哪里）。`)
  })

  it('全局参数写在命令名后面也认，不进 args', () => {
    const invocation = parse('build', 'a', '--json', '--debug')
    expect(invocation.flags).toMatchObject({ json: true, debug: true, patch: false })
    expect(invocation.kind === 'run' && invocation.args).not.toHaveProperty('json')
  })

  it('写了 --help 就只看帮助，其余写错了也不报', () => {
    expect(parse('build', '--nope', '-h')).toMatchObject({
      kind: 'help',
      command: { name: 'build' },
    })
    expect(parse('--help', 'build', '--nope')).toMatchObject({ kind: 'help' })
    expect(parse()).toMatchObject({ kind: 'help', command: undefined })
  })
})

/** 选中了哪几条、参数是什么 */
function chosen(...argv: string[]): unknown {
  const invocation = parse(...argv)
  return invocation.kind === 'run'
    ? { selected: invocation.selected.map((runnable) => runnable.name), args: invocation.args }
    : invocation.kind
}

it('普通命令选中的就是它自己', () => {
  expect(chosen('copy', 'a', 'b')).toEqual({
    selected: ['copy'],
    args: { from: 'a', to: 'b', files: [] },
  })
})

describe('原样转发的命令（passthrough）', () => {
  it('命令名后面的词一个也不解析：参数、全局参数、-- 都原样进唯一的位置参数', () => {
    const words = ['check', '--json', '-h', '--help', '--', '--fix=unsafe', '-x']
    expect(chosen('forward', ...words)).toEqual({ selected: ['forward'], args: { args: words } })
    expect(parse('forward', '--json', '--debug').flags).toMatchObject({ json: false, debug: false })
    expect(chosen('forward')).toEqual({ selected: ['forward'], args: { args: [] } })
  })

  it('全局参数只认写在命令名前面的：--help 看 ruleo 的说明', () => {
    expect(parse('--help', 'forward', 'check')).toMatchObject({
      kind: 'help',
      command: { name: 'forward' },
    })
    expect(parse('--debug', 'forward', 'check').flags).toMatchObject({ debug: true })
    // ruleo 的输出套不住被转发的工具的输出
    expect(() => parse('--json', 'forward', 'check')).toThrow(/把 --json 写到 forward 后面/)
    expect(() => parse('--patch', 'forward')).toThrow(/去掉 --patch/)
  })
})

describe('一次可以执行几条的子命令（multiple）', () => {
  it('不写就是全部，写了按写的顺序，重复的只算一次', () => {
    expect(chosen('lint')).toEqual({ selected: ['lint css', 'lint js'], args: {} })
    expect(chosen('lint', 'js')).toEqual({ selected: ['lint js'], args: {} })
    expect(chosen('lint', 'js', 'css', 'js')).toEqual({
      selected: ['lint js', 'lint css'],
      args: {},
    })
  })

  it('参数声明在命令上、几条共用：写在子命令名前后都行，带值的参数不会把名字吃掉', () => {
    const expected = { selected: ['lint js'], args: { changed: true, level: 'high' } }
    expect(chosen('lint', 'js', '-c', '--level', 'high')).toEqual(expected)
    expect(chosen('lint', '--changed', '--level', 'high', 'js')).toEqual(expected)
    expect(chosen('lint', '--level=high', 'js', '--changed')).toEqual(expected)
    // 值恰好是子命令名时还是值
    expect(chosen('lint', '--level', 'css', 'js')).toEqual({
      selected: ['lint js'],
      args: { level: 'css' },
    })
  })

  it('名字写错时报 UNKNOWN_SUBCOMMAND，和别的子命令一样', () => {
    expect(failure('lint', 'csss')).toEqual({
      code: 'UNKNOWN_SUBCOMMAND',
      message:
        'lint 没有 csss 这个子命令，你是不是想写 css：可以写 css、js，运行 pnpm ruleo lint --help 查看各自做什么。',
    })
    // 原来的全名写法
    expect(codeOf('lint', 'lint.css')).toBe('UNKNOWN_SUBCOMMAND')
  })

  it('参数名写错时先报参数：它的值不会被当成子命令名', () => {
    expect(failure('lint', '--leve', 'high', 'js').message).toContain(
      'lint 没有 --leve 这个参数，你是不是想写 --level',
    )
  })

  it('--help：写了一条看那一条，没写或写了几条看整条命令', () => {
    expect(parse('lint', 'css', '--help')).toMatchObject({
      kind: 'help',
      command: { name: 'lint' },
      subcommand: { name: 'lint css' },
    })
    expect(parse('lint', '--help')).toMatchObject({ kind: 'help', subcommand: undefined })
    expect(parse('lint', 'css', 'js', '-h')).toMatchObject({ kind: 'help', subcommand: undefined })
    expect(codeOf('lint', 'nope', '--help')).toBe('UNKNOWN_SUBCOMMAND')
    // 参数名写错时，它的值会落进子命令名：看帮助时不报
    expect(parse('lint', '--nope', 'x', '--help')).toMatchObject({
      kind: 'help',
      command: { name: 'lint' },
      subcommand: undefined,
    })
    expect(parse('lint', 'css', '--nope', 'x', '--help')).toMatchObject({
      kind: 'help',
      subcommand: { name: 'lint css' },
    })
  })
})

describe('每次只执行一条的子命令', () => {
  it.each([
    [[], { subcommand: undefined, rest: [], json: false }],
    [['pull', 'a'], { subcommand: 'pull', rest: ['a'], json: false }],
    // 子命令名前面只认全局参数
    [['--json', 'pull', '--force'], { subcommand: 'pull', rest: ['--force'], json: true }],
    // 以 - 开头的词说明没写子命令：剩下的原样留给默认的子命令，不去猜 --x 带不带值
    [['--force', 'pull'], { subcommand: undefined, rest: ['--force', 'pull'], json: false }],
    [['--', 'pull'], { subcommand: undefined, rest: ['--', 'pull'], json: false }],
  ])('splitSubcommand %j', (argv, expected) => {
    const { flags, subcommand, rest } = splitSubcommand(argv)
    expect({ subcommand, rest, json: flags.json }).toEqual(expected)
  })

  it('参数按子命令自己的声明解析', () => {
    expect(chosen('ai', 'pull', 'git', '-f')).toEqual({
      selected: ['ai pull'],
      args: { source: 'git', force: true, tool: [] },
    })
    expect(chosen('ai', 'status', '--verbose')).toEqual({
      selected: ['ai status'],
      args: { verbose: true },
    })
  })

  it('不写子命令时执行默认的那条，参数也归它', () => {
    expect(chosen('ai')).toEqual({ selected: ['ai status'], args: {} })
    expect(chosen('ai', '--verbose')).toEqual({ selected: ['ai status'], args: { verbose: true } })
    // 参数的值恰好是子命令名时还是值
    expect(chosen('ai', '--scope', 'pull')).toEqual({
      selected: ['ai status'],
      args: { scope: 'pull' },
    })
    expect(parse('ai', '--json')).toMatchObject({ kind: 'run', flags: { json: true } })
  })

  it('全局参数写在命令名、子命令名前后都行', () => {
    expect(parse('--debug', 'ai', '--json', 'pull', '--patch')).toMatchObject({
      selected: [{ name: 'ai pull' }],
      flags: { debug: true, json: true, patch: true },
    })
  })

  it('子命令名写错时报 UNKNOWN_SUBCOMMAND，给出最像的，列出所有子命令', () => {
    expect(failure('ai', 'pul')).toEqual({
      code: 'UNKNOWN_SUBCOMMAND',
      message:
        'ai 没有 pul 这个子命令，你是不是想写 pull：可以写 pull、status，运行 pnpm ruleo ai --help 查看各自做什么。',
    })
    // 有默认的子命令也一样：不带 - 的词总是子命令名
    expect(codeOf('ai', 'git')).toBe('UNKNOWN_SUBCOMMAND')
  })

  it('没有默认的子命令时要写子命令，否则报 MISSING_SUBCOMMAND 并列出子命令', () => {
    expect(failure('tool')).toEqual({
      code: 'MISSING_SUBCOMMAND',
      message:
        'tool 后面要写子命令：pnpm ruleo tool <子命令>，可以写 a、b；运行 pnpm ruleo tool --help 查看各自做什么。',
    })
    expect(codeOf('tool', '--x', 'c')).toBe('MISSING_SUBCOMMAND')
  })

  it.each([
    // 默认的子命令认得这个参数，也不把后面的名字当成它的位置参数
    [['ai', '--scope', 'x', 'pull', 'git'], 'pull', 'pnpm ruleo ai pull --scope x git'],
    [
      ['--json', 'ai', '--debug', '--verbose', 'pull'],
      'pull',
      'pnpm ruleo --json ai pull --debug --verbose',
    ],
    // 参数是后面那条子命令的：知道它带值，不会把值当成名字
    [['ai', '--tool', 'status', 'pull'], 'pull', 'pnpm ruleo ai pull --tool status'],
    [['ai', '-f', 'pull', '--json'], 'pull', 'pnpm ruleo ai pull -f --json'],
    // 默认的子命令有位置参数时也一样：不带 - 的子命令名总是子命令名
    [['open', '--line', '3', 'recent'], 'recent', 'pnpm ruleo open recent --line 3'],
    // 没有默认的子命令
    [['tool', '--x', 'a'], 'a', 'pnpm ruleo tool a --x'],
    // 照着敲要能用：带空格的值加上引号
    [['ai', '--scope', 'a b', 'pull'], 'pull', "pnpm ruleo ai pull --scope 'a b'"],
  ])('参数写在子命令名前面 %j：说明要挪到哪，给出改好的命令', (argv, name, fixed) => {
    const command = argv.find((word) => !word.startsWith('-')) ?? ''
    expect(failure(...argv)).toEqual({
      code: 'OPTION_BEFORE_SUBCOMMAND',
      message: `把子命令名 ${name} 挪到 ${command} 后面、参数前面：${fixed}。`,
    })
  })

  it('参数名写错、又写在子命令名前面：先报参数名', () => {
    // 先说挪位置的话，给出的命令照着敲还是错；而且后面那个词可能本来就是它的值
    expect(failure('ai', '--forec', 'pull')).toEqual({
      code: 'UNKNOWN_OPTION',
      message:
        'ai pull 没有 --forec 这个参数，你是不是想写 --force：运行 pnpm ruleo ai pull --help 查看用法。',
    })
    expect(codeOf('tool', '--nope', 'b')).toBe('UNKNOWN_OPTION')
  })

  it('两条子命令用了同一个简写：按默认那条的声明认，它合法的写法不报错', () => {
    expect(chosen('sync', '-s', 'pull')).toEqual({
      selected: ['sync status'],
      args: { scope: 'pull' },
    })
    expect(failure('sync', '--skip', 'pull').code).toBe('OPTION_BEFORE_SUBCOMMAND')
  })

  it('默认子命令的位置参数：参数后面的词不是子命令名、或写在 -- 后面时照常收下', () => {
    expect(chosen('open', '--line', '3', 'a.ts')).toEqual({
      selected: ['open file'],
      args: { path: 'a.ts', line: 3 },
    })
    expect(chosen('open', '--line', '3', '--', 'recent')).toEqual({
      selected: ['open file'],
      args: { path: 'recent', line: 3 },
    })
  })

  it('用了别的子命令的参数：UNKNOWN_OPTION，说明是谁的参数', () => {
    expect(failure('ai', 'status', '--force')).toEqual({
      code: 'UNKNOWN_OPTION',
      message:
        'ai status 没有 --force 这个参数（它是 ai pull 的参数）：运行 pnpm ruleo ai status --help 查看用法。',
    })
    expect(failure('ai', '-f').message).toContain('（它是 ai pull 的参数）')
    expect(codeOf('ai', 'pull', 'a', 'b')).toBe('UNEXPECTED_ARGUMENT')
  })

  it('--help：写了子命令名只看它，没写就看整条命令', () => {
    expect(parse('ai', 'pull', '--help')).toMatchObject({
      kind: 'help',
      command: { name: 'ai' },
      subcommand: { name: 'ai pull' },
    })
    expect(parse('ai', '-h', 'pull')).toMatchObject({ subcommand: { name: 'ai pull' } })
    expect(parse('ai', '--help')).toMatchObject({ kind: 'help', subcommand: undefined })
    // 看帮助时不校验，也不要求写子命令
    expect(parse('ai', '--nope', '--help')).toMatchObject({ kind: 'help', subcommand: undefined })
    expect(parse('tool', '--help')).toMatchObject({ kind: 'help', command: { name: 'tool' } })
    // 子命令名写错照样报：和不存在的命令看帮助一样
    expect(codeOf('ai', 'nope', '--help')).toBe('UNKNOWN_SUBCOMMAND')
  })
})

describe('别名', () => {
  const aliased = createRegistry([
    {
      name: 'a',
      apiVersion: 1,
      commands: {
        generate: {
          description: '生成',
          aliases: ['g', 'gen'],
          default: 'list',
          subcommands: {
            list: { description: '列出', aliases: ['ls'], run: load },
            new: {
              description: '新建',
              aliases: ['n'],
              args: { options: { force: { type: 'boolean', description: '强制' } } },
              run: load,
            },
          },
        },
        lint: {
          description: '检查',
          aliases: ['l'],
          multiple: true,
          subcommands: {
            css: { description: 'CSS', aliases: ['c'], run: load },
            js: { description: 'JS', run: load },
          },
        },
        'turbo-discover': { description: '发现', aliases: ['td'], run: load },
      },
    },
  ])
  const pick = (...argv: string[]): unknown => {
    const invocation = parseCommandLine(argv, aliased)
    return invocation.kind === 'run'
      ? invocation.selected.map((runnable) => runnable.name)
      : invocation.kind
  }
  const failed = (...argv: string[]): { code: string; message: string } => {
    try {
      parseCommandLine(argv, aliased)
    } catch (error) {
      if (error instanceof CliError) return { code: error.code, message: error.message }
      throw error
    }
    return { code: '没有报错', message: '' }
  }

  it('命令和子命令的别名和名字一样用，选中的一律是全名', () => {
    expect(pick('td')).toEqual(['turbo-discover'])
    expect(pick('g')).toEqual(['generate list'])
    expect(pick('gen', 'n', '--force')).toEqual(['generate new'])
    expect(pick('g', 'ls')).toEqual(['generate list'])
    expect(pick('generate', 'n')).toEqual(['generate new'])
  })

  it('一次执行几条的：别名和名字写的是同一条时只算一次', () => {
    expect(pick('l', 'c')).toEqual(['lint css'])
    expect(pick('lint', 'c', 'css', 'js')).toEqual(['lint css', 'lint js'])
  })

  it('--help 用别名也行，看的是那条命令', () => {
    expect(parseCommandLine(['g', 'n', '--help'], aliased)).toMatchObject({
      kind: 'help',
      command: { name: 'generate' },
      subcommand: { name: 'generate new' },
    })
    expect(parseCommandLine(['l', 'c', '-h'], aliased)).toMatchObject({
      subcommand: { name: 'lint css' },
    })
  })

  it('子命令的别名写在参数后面：一样给出改好的命令', () => {
    expect(failed('g', '--force', 'n')).toEqual({
      code: 'OPTION_BEFORE_SUBCOMMAND',
      message: '把子命令名 n 挪到 generate 后面、参数前面：pnpm ruleo generate n --force。',
    })
  })

  it('写错时建议的是名字', () => {
    expect(failed('generat').message).toContain('你是不是想写 generate')
    expect(failed('g', 'nwe').message).toContain('你是不是想写 new')
  })
})

describe('closest：名字写错时找最像的', () => {
  const names = ['check', 'explain', 'info', 'sync', 'turbo-discover']

  it.each([
    ['chekc', 'check'],
    ['explian', 'explain'],
    ['sinc', 'sync'],
    // 只写了开头，而且只有一个以它开头
    ['turbo', 'turbo-discover'],
    ['deploy', undefined],
    ['x', undefined],
  ])('%s → %s', (input, expected) => {
    expect(closest(input, names)).toBe(expected)
  })
})
