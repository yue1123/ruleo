/** 注册表：声明写错、重名都在注册时报出来，并且算到插件头上 */

import { it, expect, describe } from 'vitest'

import type { Plugin } from '../src/index.ts'

import { CliError } from '../src/core/errors.ts'
import { createRegistry } from '../src/core/registry/create.ts'

const run = (): Promise<unknown> => Promise.resolve({ run: () => ({ ok: true }) })

/** 手写的、没经过类型检查的插件：声明里什么都可能出现 */
function plugin(fields: Record<string, unknown>, name = 'p'): Plugin {
  return { name, apiVersion: 1, ...fields }
}

function failure(...plugins: Plugin[]): { code: string; message: string } {
  try {
    createRegistry(plugins)
  } catch (error) {
    if (error instanceof CliError) return { code: error.code, message: error.message }
    throw error
  }
  return { code: '没有报错', message: '' }
}

function command(spec: unknown): Plugin {
  return plugin({ commands: { go: { description: '去', args: spec, run } } })
}
/** 带子命令的命令：`fields` 覆盖命令本身的字段，`subcommand` 覆盖子命令 pull 的字段 */
function withSubcommands(
  fields: Record<string, unknown> = {},
  subcommand: Record<string, unknown> = {},
): Plugin {
  const subcommands = { pull: { description: '拉取', run, ...subcommand } }
  return plugin({ commands: { ai: { description: 'AI', subcommands, ...fields } } })
}
function option(spec: Record<string, unknown>, name = 'x'): Plugin {
  return command({ options: { [name]: { type: 'string', description: '说明', ...spec } } })
}

describe('合法的声明', () => {
  it('记下每条命令和单项来自哪个插件、带着哪份选项', () => {
    const group = plugin({ commands: { scan: { description: '扫描', group: true } } }, 'group')
    const adder = {
      ...plugin({ items: { scan: { files: { description: '文件', run } } } }, 'adder'),
      options: { depth: 2 },
    }
    // 加单项的插件排在组命令前面也行
    const registry = createRegistry([adder, group])
    expect(registry.plugins).toEqual(['adder', 'group'])
    const scan = registry.commands.get('scan')
    expect(scan).toMatchObject({ plugin: 'group', group: true, run: undefined })
    expect(scan?.items.get('files')).toMatchObject({
      name: 'scan.files',
      shortName: 'files',
      plugin: 'adder',
      options: { depth: 2 },
    })
  })

  it('子命令记下全名、短名、自己的参数和插件的选项', () => {
    const ai = {
      ...plugin(
        {
          commands: {
            ai: {
              description: 'AI 配置',
              default: 'status',
              subcommands: {
                pull: {
                  description: '拉取',
                  args: { options: { force: { type: 'boolean', description: '强制' } } },
                  run,
                },
                status: { description: '状态', run },
              },
            },
          },
        },
        'ai',
      ),
      options: { team: 'web' },
    }
    const command = createRegistry([ai]).commands.get('ai')
    expect(command).toMatchObject({ run: undefined, group: false, defaultSubcommand: 'status' })
    expect([...(command?.subcommands.keys() ?? [])]).toEqual(['pull', 'status'])
    expect(command?.subcommands.get('pull')).toMatchObject({
      name: 'ai pull',
      shortName: 'pull',
      plugin: 'ai',
      args: { options: { force: { type: 'boolean' } } },
      options: { team: 'web' },
    })
    expect(command?.subcommands.get('status')?.args).toEqual({})
  })

  it('参数的各种写法都能注册', () => {
    const spec = {
      positionals: [
        { name: 'first', description: '一', required: true },
        { name: 'rest', description: '其余', variadic: true },
      ],
      options: {
        'dry-run': { type: 'boolean', short: 'n', description: '只看' },
        level: { type: 'string', choices: ['a', 'b'], default: 'a', description: '级别' },
        count: { type: 'number', default: 0, description: '数量' },
        tag: { type: 'string', multiple: true, description: '标签' },
      },
    }
    expect(failure(command(spec))).toMatchObject({ code: '没有报错' })
  })
})

describe('声明写错：PLUGIN_INVALID，报错里有插件名和改法', () => {
  it.each([
    ['commands 不是对象', plugin({ commands: [] }), 'commands 写错了'],
    [
      '命令名有大写',
      plugin({ commands: { Go: { description: 'x', run } } }),
      '命令名只能用小写字母',
    ],
    [
      '命令名有空格',
      plugin({ commands: { 'a b': { description: 'x', run } } }),
      '命令名只能用小写字母',
    ],
    ['没有 description', plugin({ commands: { go: { run } } }), '加上 description'],
    [
      'description 是空的',
      plugin({ commands: { go: { description: ' ', run } } }),
      '加上 description',
    ],
    [
      'run 不是函数',
      plugin({ commands: { go: { description: 'x', run: './go.ts' } } }),
      "run 写成 () => import('./模块.ts')",
    ],
    [
      '没有 run',
      plugin({ commands: { go: { description: 'x' } } }),
      "run 写成 () => import('./模块.ts')",
    ],
    [
      'group 写了别的值',
      plugin({ commands: { go: { description: 'x', group: 'yes' } } }),
      'group 只能写 true',
    ],
    [
      '组命令带了 run',
      plugin({ commands: { go: { description: 'x', group: true, run } } }),
      '不能有 run',
    ],
    [
      '组命令声明了位置参数',
      plugin({
        commands: {
          go: {
            description: 'x',
            group: true,
            args: { positionals: [{ name: 'a', description: 'x' }] },
          },
        },
      }),
      '不能自己声明',
    ],
    ['args 不是对象', command('--x'), 'args 写成 defineArguments'],
    ['options 不是对象', command({ options: [] }), 'args.options 写成对象'],
    ['positionals 不是数组', command({ positionals: {} }), 'args.positionals 写成数组'],
    ['参数和全局参数重名', option({}, 'json'), '它是内核的参数'],
    ['参数名是驼峰', option({}, 'dryRun'), '参数名只能用小写字母'],
    ['参数名以 no- 开头', option({ type: 'boolean' }, 'no-cache'), '声明成 cache'],
    ['type 不认识', option({ type: 'array' }), 'type 只能是 boolean、string 或 number'],
    ['参数没有 description', option({ description: undefined }), '加上 description'],
    ['short 不是一个字母', option({ short: 'xy' }), 'short 只能是一个字母'],
    ['short 和全局参数的 -h 冲突', option({ short: 'h' }), '简写 -h 已经被别的参数用了'],
    [
      '两个参数用了同一个 short',
      command({
        options: {
          a: { type: 'boolean', short: 'x', description: 'a' },
          b: { type: 'boolean', short: 'x', description: 'b' },
        },
      }),
      '简写 -x 已经被别的参数用了',
    ],
    ['开关写了 multiple', option({ type: 'boolean', multiple: true }), '开关不能写多次'],
    [
      '数字写了 choices',
      option({ type: 'number', choices: ['1'] }),
      'choices 只能给 string 类型的参数用',
    ],
    ['choices 是空的', option({ choices: [] }), 'choices 只能给 string 类型的参数用'],
    [
      'default 的类型不对',
      option({ type: 'number', default: '1' }),
      'default 要和 type 一致，写成 number',
    ],
    [
      'default 不在 choices 里',
      option({ choices: ['a'], default: 'b' }),
      'default 要是 choices 里的一个值',
    ],
    [
      'required 和 default 都写了',
      option({ required: true, default: 'a' }),
      'required 和 default 只写一个',
    ],
    ['multiple 写了 default', option({ multiple: true, default: 'a' }), '不支持 default'],
    ['位置参数没有名字', command({ positionals: [{ description: 'x' }] }), 'name 只能用小写字母'],
    [
      '位置参数重名',
      command({
        positionals: [
          { name: 'a', description: 'x' },
          { name: 'a', description: 'y' },
        ],
      }),
      'a 这个名字已经用过了',
    ],
    [
      '位置参数和参数重名',
      command({
        options: { a: { type: 'boolean', description: 'x' } },
        positionals: [{ name: 'a', description: 'y' }],
      }),
      'a 这个名字已经用过了',
    ],
    [
      'variadic 后面还有',
      command({
        positionals: [
          { name: 'a', description: 'x', variadic: true },
          { name: 'b', description: 'y' },
        ],
      }),
      '只能放在最后',
    ],
    [
      '必填的排在可选的后面',
      command({
        positionals: [
          { name: 'a', description: 'x' },
          { name: 'b', description: 'y', required: true },
        ],
      }),
      '必填的位置参数要写在可选的前面',
    ],
    ['subcommands 不是对象', withSubcommands({ subcommands: [] }), 'subcommands 写成非空的对象'],
    ['subcommands 是空的', withSubcommands({ subcommands: {} }), 'subcommands 写成非空的对象'],
    ['组命令又写了子命令', withSubcommands({ group: true }), '组命令和子命令只能选一种'],
    ['带子命令的命令有自己的 run', withSubcommands({ run }), '不能有自己的 run'],
    ['带子命令的命令有自己的 args', withSubcommands({ args: {} }), '不能有自己的 args'],
    [
      'default 不是子命令的名字',
      withSubcommands({ default: 'push' }),
      'default 要写成一条子命令的名字（pull）',
    ],
    [
      '没有子命令却写了 default',
      plugin({ commands: { go: { description: 'x', default: 'a', run } } }),
      '只有写了 subcommands 的命令能用',
    ],
    [
      '子命令名有大写',
      withSubcommands({ subcommands: { Pull: { description: 'x', run } } }),
      '子命令名和命令名的规则一样',
    ],
    [
      '子命令不是对象',
      withSubcommands({ subcommands: { pull: 'x' } }),
      '写成对象 { description, run }',
    ],
    ['子命令没有 description', withSubcommands({}, { description: undefined }), '加上 description'],
    [
      '子命令没有 run',
      withSubcommands({}, { run: undefined }),
      "run 写成 () => import('./模块.ts')",
    ],
    ['子命令写了 group', withSubcommands({}, { group: true }), '去掉 group'],
    [
      '子命令下面又有子命令',
      withSubcommands({}, { subcommands: { a: { description: 'x', run } } }),
      '去掉 subcommands',
    ],
    [
      '子命令的参数写错，报错里有子命令的全名',
      withSubcommands({}, { args: { options: { dryRun: { type: 'boolean', description: 'x' } } } }),
      '的子命令 ai pull声明的参数 --dryRun',
    ],
    ['items 不是对象', plugin({ items: [] }), 'items 写错了'],
    [
      '单项名不对',
      plugin({ items: { check: { 'A.b': { description: 'x', run } } } }),
      '单项名只能用小写字母',
    ],
    [
      '单项没有 run',
      plugin({ items: { check: { a: { description: 'x' } } } }),
      "run 写成 () => import('./模块.ts')",
    ],
  ])('%s', (_, declared, message) => {
    const { code, message: actual } = failure(declared)
    expect(code).toBe('PLUGIN_INVALID')
    expect(actual).toContain('插件「p」')
    expect(actual).toContain(message)
  })
})

describe('插件之间', () => {
  const group = plugin({ commands: { scan: { description: '扫描', group: true } } }, 'group')
  const leaf = plugin({ commands: { build: { description: '构建', run } } }, 'leaf')
  const item = (name: string, target = 'scan'): Plugin =>
    plugin({ items: { [target]: { files: { description: '文件', run } } } }, name)

  it.each([
    ['两个插件同名', [leaf, leaf], 'PLUGIN_DUPLICATE'],
    ['API 版本不对', [{ ...leaf, apiVersion: 2 }], 'PLUGIN_API_VERSION'],
    ['命令重名', [leaf, { ...leaf, name: 'other' }], 'COMMAND_CONFLICT'],
    ['单项重名', [group, item('a'), item('b')], 'ITEM_CONFLICT'],
    ['单项指向的命令不存在', [item('a')], 'ITEM_WITHOUT_GROUP'],
    ['单项指向的不是组命令', [leaf, item('a', 'build')], 'ITEM_WITHOUT_GROUP'],
    [
      '单项指向带子命令的命令',
      [
        plugin(
          {
            commands: {
              ai: { description: 'AI', subcommands: { pull: { description: 'x', run } } },
            },
          },
          'ai',
        ),
        item('a', 'ai'),
      ],
      'ITEM_WITHOUT_GROUP',
    ],
  ])('%s → %s', (_, plugins, code) => {
    expect(failure(...plugins).code).toBe(code)
  })

  it('旧版 API 写的插件先报版本不对，不去挑它声明的毛病', () => {
    expect(failure({ name: 'old', apiVersion: 0, commands: [] } as unknown as Plugin).code).toBe(
      'PLUGIN_API_VERSION',
    )
  })
})
