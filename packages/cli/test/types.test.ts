/**
 * 插件 API 的类型：参数的声明要能一路推到 `context.args`，声明和 run 对不上要编译失败。
 * 这里的断言由 `pnpm typecheck`（tsc）检查：每个 `@ts-expect-error` 下面一行必须真的报错，否则 tsc 失败。
 */

import { it, expectTypeOf } from 'vitest'

import type { Context, ArgumentsSpec, InferArguments } from '../src/index.ts'

import { defineRun, definePlugin, defineArguments } from '../src/index.ts'

const deployArguments = defineArguments({
  positionals: [
    { name: 'app', description: '应用', required: true },
    { name: 'region', description: '地区' },
    { name: 'files', description: '文件', variadic: true },
  ],
  options: {
    force: { type: 'boolean', description: '强制' },
    retries: { type: 'number', default: 3, description: '重试次数' },
    env: {
      type: 'string',
      required: true,
      choices: ['staging', 'production'],
      description: '环境',
    },
    tag: { type: 'string', multiple: true, description: '标签' },
    message: { type: 'string', description: '说明' },
  },
})

interface DeployOptions {
  token: string
}

const deployRun = defineRun<typeof deployArguments, DeployOptions>(({ args, options }) => ({
  ok: options.token !== '' && args.retries > 0,
}))
const plainRun = defineRun(() => ({ ok: true }))
function load<Module>(module: Module) {
  return (): Promise<Module> => Promise.resolve(module)
}

it('args 的类型从声明推出', () => {
  expectTypeOf<InferArguments<typeof deployArguments>>().toEqualTypeOf<{
    app: string
    region: string | undefined
    files: string[]
    retries: number
    env: 'production' | 'staging'
    tag: string[]
    force?: boolean
    message?: string
  }>()
  expectTypeOf<Parameters<typeof deployRun>[0]>().toEqualTypeOf<
    Context<typeof deployArguments, DeployOptions>
  >()
  // 没声明参数的命令，args 上什么都没有
  expectTypeOf<keyof Parameters<typeof plainRun>[0]['args']>().toBeNever()
})

/** 这份声明对应的 args：值是假的，只取类型 */
function valuesOf<Spec extends ArgumentsSpec>(spec: Spec): InferArguments<Spec> {
  return spec as never
}

it('只声明了 options 或只声明了 positionals 时，另一半不会放进任意名字', () => {
  const onlyOptions = defineArguments({
    options: { all: { type: 'boolean', description: '全部' } },
  })
  expectTypeOf(valuesOf(onlyOptions)).toEqualTypeOf<{ all?: boolean }>()
  const onlyPositionals = defineArguments({ positionals: [{ name: 'file', description: '文件' }] })
  expectTypeOf(valuesOf(onlyPositionals)).toEqualTypeOf<{ file: string | undefined }>()
})

it('插件工厂的参数是各个 run 要求的选项', () => {
  const deploy = definePlugin({
    name: 'deploy',
    apiVersion: 1,
    commands: {
      deploy: { description: '部署', args: deployArguments, run: load({ run: deployRun }) },
      // 不用选项的 run 可以和用选项的放在同一个插件里
      status: { description: '状态', run: load({ run: plainRun }) },
      all: { description: '一次可以执行几条', multiple: true, subcommands: {} },
    },
    subcommands: {
      all: {
        cleanup: {
          description: '另一个 run 要求别的选项',
          run: load({
            run: defineRun<Record<never, never>, { dryRun?: boolean }>(() => ({ ok: true })),
          }),
        },
      },
    },
  })
  expectTypeOf(deploy).parameters.toEqualTypeOf<[options: DeployOptions & { dryRun?: boolean }]>()
  deploy({ token: 't' })
  // @ts-expect-error 少了必填的选项
  deploy({ dryRun: true })
  // @ts-expect-error 选项必填，不能不传
  deploy()

  const simple = definePlugin({
    name: 'simple',
    apiVersion: 1,
    commands: { status: { description: '状态', run: load({ run: plainRun }) } },
  })
  expectTypeOf(simple).parameters.toEqualTypeOf<[]>()
})

// 下面的 @ts-expect-error 报「Unused '@ts-expect-error' directive」时，不要删指令：是对不上的 run 不再报错了。
// 多半是 src/api/command.ts 的类型改成了按参数的声明参数化（见那个文件开头的说明），改回按 args 的类型
it('声明和 run 对不上时编译失败，报错落在 run 上', () => {
  const otherArguments = defineArguments({
    options: { all: { type: 'boolean', description: '全部' } },
  })
  definePlugin({
    name: 'wrong',
    apiVersion: 1,
    commands: {
      // @ts-expect-error run 是按 deployArguments 写的，这条命令声明的是 otherArguments
      mismatch: { description: '参数对不上', args: otherArguments, run: load({ run: deployRun }) },
      // @ts-expect-error run 要参数，这条命令没声明
      missing: { description: '没声明参数', run: load({ run: deployRun }) },
      // @ts-expect-error 返回值不是 Result
      result: { description: '返回值不对', run: load({ run: () => ({ success: true }) }) },
      // @ts-expect-error 模块没有导出 run
      module: { description: '没有 run', run: load({ handler: plainRun }) },
      // @ts-expect-error 普通命令必须有 run
      empty: { description: '没有 run' },
    },
  })

  defineRun<typeof deployArguments>(({ args }) => {
    // @ts-expect-error 没声明过的参数
    void args.nope
    // @ts-expect-error choices 之外的值
    return { ok: args.env === 'test' }
  })
})

it('子命令：args 按各自的声明推出，default 只能写子命令的名字', () => {
  const pullArguments = defineArguments({
    options: { force: { type: 'boolean', description: '强制' } },
  })
  const pullRun = defineRun<typeof pullArguments, { team: string }>(({ args, options }) => ({
    ok: args.force === true && options.team !== '',
  }))
  const ai = definePlugin({
    name: 'ai',
    apiVersion: 1,
    commands: {
      ai: {
        description: '同步团队的 AI 配置',
        default: 'status',
        subcommands: {
          pull: { description: '拉取', args: pullArguments, run: load({ run: pullRun }) },
          status: { description: '状态', run: load({ run: plainRun }) },
        },
      },
    },
  })
  // 子命令的 run 要求的选项也算进工厂的参数
  expectTypeOf(ai).parameters.toEqualTypeOf<[options: { team: string }]>()

  definePlugin({
    name: 'wrong',
    apiVersion: 1,
    commands: {
      mismatch: {
        description: '子命令的参数对不上',
        subcommands: {
          // @ts-expect-error run 是按 deployArguments 写的，这条子命令声明的是 pullArguments
          pull: { description: '拉取', args: pullArguments, run: load({ run: deployRun }) },
        },
      },
      missing: {
        description: '子命令没有 run',
        // @ts-expect-error 子命令必须有 run
        subcommands: { pull: { description: '拉取' } },
      },
      fallback: {
        description: 'default 不是子命令的名字',
        // @ts-expect-error 没有 statsu 这条子命令
        default: 'statsu',
        subcommands: { status: { description: '状态', run: load({ run: plainRun }) } },
      },
      own: {
        description: '自己也有 run',
        // @ts-expect-error 带子命令的命令不能有自己的 run
        run: load({ run: plainRun }),
        subcommands: { status: { description: '状态', run: load({ run: plainRun }) } },
      },
      forward: {
        description: '原样转发，却分了子命令',
        // @ts-expect-error passthrough 的命令不分子命令
        passthrough: true,
        subcommands: { status: { description: '状态', run: load({ run: plainRun }) } },
      },
      shared: {
        description: '每次只执行一条，却有自己的 args',
        // @ts-expect-error 参数写进用到它的子命令里
        args: pullArguments,
        subcommands: { status: { description: '状态', run: load({ run: plainRun }) } },
      },
      // @ts-expect-error 没有子命令的命令不能写 default
      plain: { description: '普通命令', default: 'x', run: load({ run: plainRun }) },
      // @ts-expect-error 没有子命令的命令不能写 multiple
      several: { description: '普通命令', multiple: true, run: load({ run: plainRun }) },
    },
  })
})

it('一次可以执行几条的子命令：run 按命令上共用的 args 写', () => {
  const scanArguments = defineArguments({
    options: { changed: { type: 'boolean', description: '只看改动' } },
  })
  const scanRun = defineRun<typeof scanArguments, { depth: number }>(({ args, options }) => ({
    ok: args.changed === true && options.depth > 0,
  }))
  const scan = definePlugin({
    name: 'scan',
    apiVersion: 1,
    commands: {
      scan: {
        description: '扫描',
        multiple: true,
        args: scanArguments,
        subcommands: {
          files: { description: '文件', run: load({ run: scanRun }) },
          links: { description: '链接，用不到参数', run: load({ run: plainRun }) },
        },
      },
    },
  })
  expectTypeOf(scan).parameters.toEqualTypeOf<[options: { depth: number }]>()

  definePlugin({
    name: 'wrong',
    apiVersion: 1,
    commands: {
      mismatch: {
        description: '子命令不是按共用的参数写的',
        multiple: true,
        args: scanArguments,
        subcommands: {
          // @ts-expect-error run 是按 deployArguments 写的，命令上声明的是 scanArguments
          files: { description: '文件', run: load({ run: deployRun }) },
        },
      },
      own: {
        description: '子命令有自己的 args',
        multiple: true,
        subcommands: {
          files: {
            description: '文件',
            // @ts-expect-error 参数由几条子命令共用，写在命令上
            args: scanArguments,
            run: load({ run: plainRun }),
          },
        },
      },
      fallback: {
        description: '又写了 default',
        multiple: true,
        // @ts-expect-error 不写子命令时全部执行，没有默认的那一条
        default: 'files',
        subcommands: { files: { description: '文件', run: load({ run: plainRun }) } },
      },
    },
    subcommands: {
      check: {
        own: {
          description: '往别的命令里加的也不能有自己的 args',
          // @ts-expect-error 参数由几条子命令共用，写在声明命令的插件里
          args: scanArguments,
          run: load({ run: plainRun }),
        },
        // @ts-expect-error 模块没有导出 run
        module: { description: '没有 run', run: load({ handler: plainRun }) },
      },
    },
  })
})
