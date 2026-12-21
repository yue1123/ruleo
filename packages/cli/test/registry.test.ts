/** 注册表：声明写错、重名都在注册时报出来，并且算到插件头上 */

import { it, expect, describe } from 'vitest'

import type { Plugin } from '../src/index.ts'

import { CliError } from '../src/core/errors.ts'
import { lookupCommand, createRegistry } from '../src/core/registry/create.ts'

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
/** 收下全部词的位置参数 */
const REST = { name: 'args', description: '参数', variadic: true }
/** 原样转发的命令：`fields` 覆盖命令的字段 */
function passthrough(fields: Record<string, unknown>): Plugin {
  const go = { description: '去', passthrough: true, args: { positionals: [REST] }, run, ...fields }
  return plugin({ commands: { go } })
}
function option(spec: Record<string, unknown>, name = 'x'): Plugin {
  return command({ options: { [name]: { type: 'string', description: '说明', ...spec } } })
}

describe('合法的声明', () => {
  it('别的插件加进来的子命令：记下来自哪个插件、带着哪份选项，参数是命令上共用的那份', () => {
    const shared = { options: { depth: { type: 'number', description: '深度' } } }
    const owner = plugin(
      {
        commands: {
          scan: {
            description: '扫描',
            multiple: true,
            args: shared,
            subcommands: { links: { description: '链接', run } },
          },
        },
      },
      'owner',
    )
    const adder = {
      ...plugin({ subcommands: { scan: { files: { description: '文件', run } } } }, 'adder'),
      options: { depth: 2 },
    }
    // 加子命令的插件排在声明命令的插件前面也行；命令自己的子命令总是排在前面
    const registry = createRegistry([adder, owner])
    expect(registry.plugins).toEqual(['adder', 'owner'])
    const scan = registry.commands.get('scan')
    expect(scan).toMatchObject({ plugin: 'owner', multiple: true, args: shared })
    expect([...(scan?.subcommands?.keys() ?? [])]).toEqual(['links', 'files'])
    expect(scan?.subcommands?.get('files')).toMatchObject({
      name: 'scan files',
      shortName: 'files',
      plugin: 'adder',
      args: shared,
      options: { depth: 2 },
    })
  })

  it('一次可以执行几条的命令，自己可以还没有子命令', () => {
    const scan = { description: '扫描', multiple: true, subcommands: {} }
    expect(failure(plugin({ commands: { scan } }))).toMatchObject({ code: '没有报错' })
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
    expect(command).toMatchObject({ multiple: false, defaultSubcommand: 'status' })
    expect([...(command?.subcommands?.keys() ?? [])]).toEqual(['pull', 'status'])
    expect(command?.subcommands?.get('pull')).toMatchObject({
      name: 'ai pull',
      shortName: 'pull',
      plugin: 'ai',
      args: { options: { force: { type: 'boolean' } } },
      options: { team: 'web' },
    })
    expect(command?.subcommands?.get('status')?.args).toEqual({})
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
      '外部插件声明了 standalone：配置读不了时它本身就不在，写了也不生效',
      plugin({ commands: { go: { description: 'x', standalone: true, run } } }),
      '去掉 standalone。只有 ruleo 的内置命令能声明不依赖项目配置',
    ],
    ['passthrough 写成 false', passthrough({ passthrough: false }), 'passthrough 只能写 true'],
    [
      'passthrough 又写了子命令：词都原样交给 run，分不出子命令',
      withSubcommands({ passthrough: true }),
      'passthrough 的命令把命令名后面的词原样交给 run，不分子命令',
    ],
    [
      'passthrough 声明了参数：不解析，参数永远收不到',
      passthrough({
        args: {
          options: { x: { type: 'boolean', description: 'x' } },
          positionals: [REST],
        },
      }),
      '只能声明一个 variadic 的位置参数',
    ],
    [
      'passthrough 的位置参数不是 variadic',
      passthrough({ args: { positionals: [{ name: 'args', description: '参数' }] } }),
      '只能声明一个 variadic 的位置参数',
    ],
    [
      'passthrough 没有位置参数：词没有地方放',
      passthrough({ args: undefined }),
      '只能声明一个 variadic 的位置参数',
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
      '插件上有不认识的字段：不能悄悄忽略，里面声明的东西会少掉',
      plugin({ items: { check: { a: { description: 'x', run } } } }),
      '的 items 不认识：插件只能写 name、apiVersion、commands、subcommands',
    ],
    [
      'aliases 不是数组',
      plugin({ commands: { go: { description: 'x', aliases: 'g', run } } }),
      "aliases 写成字符串数组，如 aliases: ['g']",
    ],
    [
      '别名的写法不对',
      plugin({ commands: { go: { description: 'x', aliases: ['G'], run } } }),
      '别名 G 的写法和名字一样',
    ],
    [
      '别名就是名字本身',
      plugin({ commands: { go: { description: 'x', aliases: ['go'], run } } }),
      '去掉别名 go：它就是名字本身',
    ],
    [
      '别名写了两次',
      plugin({ commands: { go: { description: 'x', aliases: ['g', 'g'], run } } }),
      '别名 g 写了两次',
    ],
    [
      '子命令的别名也查',
      withSubcommands({}, { aliases: ['p q'] }),
      '的子命令 ai pull：别名 p q 的写法和名字一样',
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
    ['带子命令的命令有自己的 run', withSubcommands({ run }), '不能有自己的 run'],
    [
      '每次只执行一条子命令的命令有自己的 args',
      withSubcommands({ args: {} }),
      '参数写进用到它的子命令里',
    ],
    ['multiple 写了别的值', withSubcommands({ multiple: 'yes' }), 'multiple 只能写 true'],
    [
      '没有子命令却写了 multiple',
      plugin({ commands: { go: { description: 'x', multiple: true } } }),
      '只有写了 subcommands 的命令能用',
    ],
    [
      'multiple 和 default 都写了',
      withSubcommands({ multiple: true, default: 'pull' }),
      '不写子命令时全部执行',
    ],
    [
      '一次可以执行几条的命令声明了位置参数',
      withSubcommands({
        multiple: true,
        args: { positionals: [{ name: 'a', description: 'x' }] },
      }),
      '位置参数是子命令的名字',
    ],
    [
      '一次可以执行几条的命令，子命令有自己的 args',
      withSubcommands({ multiple: true }, { args: {} }),
      '参数由几条子命令共用',
    ],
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
    ['子命令写了 multiple', withSubcommands({}, { multiple: true }), '去掉 multiple'],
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
    ['插件的 subcommands 不是对象', plugin({ subcommands: [] }), 'subcommands 写错了'],
    [
      '插件的 subcommands 少写了一层',
      plugin({ subcommands: { check: 'a' } }),
      '的 subcommands.check 写错了',
    ],
    [
      '加进去的子命令名不对',
      plugin({ subcommands: { check: { 'A.b': { description: 'x', run } } } }),
      '子命令名和命令名的规则一样',
    ],
    [
      '加进去的子命令没有 run',
      plugin({ subcommands: { check: { a: { description: 'x' } } } }),
      "run 写成 () => import('./模块.ts')",
    ],
    [
      '加进去的子命令有自己的 args',
      plugin({ subcommands: { check: { a: { description: 'x', args: {}, run } } } }),
      '参数由几条子命令共用',
    ],
  ])('%s', (_, declared, message) => {
    const { code, message: actual } = failure(declared)
    expect(code).toBe('PLUGIN_INVALID')
    expect(actual).toContain('插件「p」')
    expect(actual).toContain(message)
  })
})

it('passthrough 的命令：只有一个 variadic 的位置参数', () => {
  const go = lookupCommand(createRegistry([passthrough({})]), 'go')
  expect(go).toMatchObject({ passthrough: 'args', args: { positionals: [REST] } })
})

it('内置插件可以声明 standalone', () => {
  const builtin = plugin({ commands: { go: { description: 'x', standalone: true, run } } })
  expect(createRegistry([], [builtin]).commands.has('go')).toBe(true)
})

describe('插件之间', () => {
  const owner = plugin(
    { commands: { scan: { description: '扫描', multiple: true, subcommands: {} } } },
    'owner',
  )
  const leaf = plugin({ commands: { build: { description: '构建', run } } }, 'leaf')
  const adder = (name: string, target = 'scan'): Plugin =>
    plugin({ subcommands: { [target]: { files: { description: '文件', run } } } }, name)

  it.each([
    ['两个插件同名', [leaf, leaf], 'PLUGIN_DUPLICATE'],
    ['API 版本不对', [{ ...leaf, apiVersion: 2 }], 'PLUGIN_API_VERSION'],
    ['命令重名', [leaf, { ...leaf, name: 'other' }], 'COMMAND_CONFLICT'],
    ['子命令重名', [owner, adder('a'), adder('b')], 'SUBCOMMAND_CONFLICT'],
    ['往不存在的命令里加子命令', [adder('a')], 'SUBCOMMAND_TARGET_INVALID'],
    ['往普通命令里加子命令', [leaf, adder('a', 'build')], 'SUBCOMMAND_TARGET_INVALID'],
    [
      '往每次只执行一条子命令的命令里加',
      [
        plugin(
          {
            commands: {
              ai: { description: 'AI', subcommands: { pull: { description: 'x', run } } },
            },
          },
          'ai',
        ),
        adder('a', 'ai'),
      ],
      'SUBCOMMAND_TARGET_INVALID',
    ],
  ])('%s → %s', (_, plugins, code) => {
    expect(failure(...plugins).code).toBe(code)
  })

  it.each([
    [
      '别名和后注册的命令名重名',
      [
        plugin({ commands: { generate: { description: 'x', aliases: ['g'], run } } }, 'gen'),
        plugin({ commands: { g: { description: 'x', run } } }, 'other'),
      ],
      '插件「other」的命令 g 和「gen」的命令 generate（别名 g）重名：给其中一个换个名字或别名。',
    ],
    [
      '别名和先注册的命令名重名',
      [
        plugin({ commands: { g: { description: 'x', run } } }, 'other'),
        plugin({ commands: { generate: { description: 'x', aliases: ['g'], run } } }, 'gen'),
      ],
      '插件「gen」的命令 generate（别名 g）和「other」的命令 g 重名：给其中一个换个名字或别名。',
    ],
    [
      '两个别名重名',
      [
        plugin({ commands: { go: { description: 'x', aliases: ['g'], run } } }, 'a'),
        plugin({ commands: { get: { description: 'x', aliases: ['g'], run } } }, 'b'),
      ],
      '插件「b」的命令 get（别名 g）和「a」的命令 go（别名 g）重名：给其中一个换个名字或别名。',
    ],
  ])('%s → COMMAND_CONFLICT，说清楚哪个是别名', (_, plugins, message) => {
    expect(failure(...plugins)).toEqual({ code: 'COMMAND_CONFLICT', message })
  })

  it('子命令的别名和别的插件加的子命令重名 → SUBCOMMAND_CONFLICT', () => {
    const scan = plugin(
      {
        commands: {
          scan: {
            description: '扫描',
            multiple: true,
            subcommands: { links: { description: '链接', aliases: ['files'], run } },
          },
        },
      },
      'owner',
    )
    expect(failure(scan, adder('a'))).toEqual({
      code: 'SUBCOMMAND_CONFLICT',
      message:
        '插件「a」的子命令 scan files 和「owner」的子命令 scan links（别名 files）重名：给其中一个换个名字或别名。',
    })
  })

  it('别名记在注册表里，按别名往命令里加子命令不认', () => {
    const owner2 = plugin(
      {
        commands: {
          scan: { description: '扫描', aliases: ['s'], multiple: true, subcommands: {} },
        },
      },
      'owner',
    )
    const registry = createRegistry([owner2])
    expect(lookupCommand(registry, 's')?.name).toBe('scan')
    expect(registry.commands.get('scan')).toMatchObject({ aliases: ['s'] })
    expect(failure(owner2, adder('a', 's')).code).toBe('SUBCOMMAND_TARGET_INVALID')
  })

  it('和内置插件重名：让使用者给自己的插件换名字，不去说配置里有两个', () => {
    try {
      createRegistry([leaf], [{ ...leaf }])
      expect.unreachable()
    } catch (error) {
      expect(error).toMatchObject({
        code: 'PLUGIN_DUPLICATE',
        message:
          '给 ruleo.config.ts 里名为「leaf」的插件换个名字：ruleo 的内置插件已经用了这个名字。',
      })
    }
  })

  it('旧版 API 写的插件先报版本不对，不去挑它声明的毛病', () => {
    expect(failure({ name: 'old', apiVersion: 0, commands: [] } as unknown as Plugin).code).toBe(
      'PLUGIN_API_VERSION',
    )
  })
})
