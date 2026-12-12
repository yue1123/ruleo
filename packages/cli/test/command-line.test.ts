/** 参数解析的纯函数：不读配置、不执行，直接拿声明和 argv 调用 */

import { it, expect, describe } from 'vitest'

import type { Plugin } from '../src/index.ts'

import { CliError } from '../src/core/errors.ts'
import { closest } from '../src/core/command-line/suggest.ts'
import { createRegistry } from '../src/core/registry/create.ts'
import { parseCommandLine } from '../src/core/command-line/parse.ts'
import { split, peekGlobalFlags } from '../src/core/command-line/split.ts'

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
    lint: { description: '检查', group: true },
  },
  items: { lint: { css: { description: 'CSS', run: load }, js: { description: 'JS', run: load } } },
}
const registry = createRegistry([PLUGIN])

function parse(...argv: string[]): ReturnType<typeof parseCommandLine> {
  return parseCommandLine(argv, registry)
}

/** 解析出错时的 code */
function codeOf(...argv: string[]): string {
  try {
    parse(...argv)
  } catch (error) {
    if (error instanceof CliError) return error.code
    throw error
  }
  return '没有报错'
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

describe('组命令：位置参数是单项的名字', () => {
  const selected = (...argv: string[]): string[] => {
    const invocation = parse('lint', ...argv)
    return invocation.kind === 'run' ? (invocation.items ?? []).map((item) => item.name) : []
  }

  it('不写就是全部，写了按写的顺序，重复的只算一次', () => {
    expect(selected()).toEqual(['lint.css', 'lint.js'])
    expect(selected('js')).toEqual(['lint.js'])
    expect(selected('js', 'lint.css', 'js')).toEqual(['lint.js', 'lint.css'])
  })

  it('普通命令没有 items', () => {
    expect(parse('build', 'a')).toMatchObject({ kind: 'run', items: undefined })
  })

  it('名字不对时报 UNKNOWN_ITEM', () => {
    expect(codeOf('lint', 'ts')).toBe('UNKNOWN_ITEM')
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
