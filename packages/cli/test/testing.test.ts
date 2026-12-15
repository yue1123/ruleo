/** `@ruleo/cli/testing` 的 runCommand：插件作者不起进程、不建临时仓库，直接测一条命令的 run */

import { it, expect, describe } from 'vitest'

import { failureOf } from './helpers.ts'
import { runCommand } from '../src/testing.ts'
import { CliError } from '../src/core/errors.ts'
import { defineRun, UsageError, definePlugin, defineArguments } from '../src/index.ts'

interface Options {
  registry: string
}

const publishArguments = defineArguments({
  positionals: [{ name: 'file', description: '改了哪个文件', required: true }],
  options: { tag: { type: 'string', default: 'latest', description: '发布到哪个 tag' } },
})

const release = definePlugin({
  name: 'release',
  apiVersion: 1,
  commands: {
    publish: {
      description: '发布文件所在的包',
      args: publishArguments,
      run: () =>
        Promise.resolve({
          run: defineRun<typeof publishArguments, Options>(
            async ({ args, options, workspace, log, mode }) => {
              const owner = await workspace.packageOf(args.file)
              if (owner === undefined) {
                throw new UsageError(`${args.file} 不在仓库里，换一个仓库里的文件。`, {
                  code: 'RELEASE_OUTSIDE',
                })
              }
              log.info(`发布 ${owner.name}`)
              log.debug('调试信息')
              const target = `${options.registry}/${owner.name}@${args.tag}`
              return { ok: true, data: { target, cwd: owner.path, dryRun: mode.patch } }
            },
          ),
        }),
    },
    channel: {
      description: '管理发布渠道',
      subcommands: {
        list: {
          description: '列出渠道',
          run: () =>
            Promise.resolve({
              run: defineRun<Record<never, never>, Options>(({ options }) => ({
                ok: true,
                data: [options.registry],
                // 一次只执行一条的子命令和普通命令一样能设 exitCode
                exitCode: 0,
              })),
            }),
        },
      },
    },
    broken: {
      description: '返回值不对',
      run: () =>
        Promise.resolve({ run: defineRun(() => ({ ok: true, text: 1 as unknown as string })) }),
    },
  },
  subcommands: {
    check: {
      versions: {
        description: '版本号一致',
        run: () =>
          Promise.resolve({
            run: defineRun(async ({ workspace }) => {
              const packages = await workspace.packages()
              return { ok: packages.length === 2, data: packages.map((item) => item.name) }
            }),
          }),
      },
      changed: {
        description: '这次改动影响到哪些包',
        run: () =>
          Promise.resolve({
            run: defineRun(async ({ workspace }) => {
              const { all, files, packages } = await workspace.affected()
              return { ok: true, data: { all, files, packages: packages.map((item) => item.name) } }
            }),
          }),
      },
      settings: {
        description: '读 ruleo.config.ts 里的设置',
        run: () =>
          Promise.resolve({ run: defineRun(({ config }) => ({ ok: true, data: config })) }),
      },
    },
  },
})

const PACKAGES = [
  { name: 'root', dir: '.' },
  { name: '@x/ui', dir: 'packages/ui' },
]
const plugin = release({ registry: 'https://registry.example' })

describe('runCommand', () => {
  it('用假的包列表执行命令：选项随插件带进来，结果就是 run 的返回值', async () => {
    const { result, logs } = await runCommand(plugin, 'publish', {
      args: { file: 'packages/ui/src/button.ts', tag: 'next' },
      root: '/repo',
      packages: PACKAGES,
    })
    expect(result).toEqual({
      ok: true,
      data: {
        target: 'https://registry.example/@x/ui@next',
        cwd: '/repo/packages/ui',
        dryRun: false,
      },
    })
    expect(logs).toEqual(['发布 @x/ui'])
  })

  it('mode 没写的都是 false，写了的生效；debug 打开时 log.debug 也记下来', async () => {
    const { result, logs } = await runCommand(plugin, 'publish', {
      args: { file: 'a.ts', tag: 'latest' },
      root: '/repo',
      packages: PACKAGES,
      mode: { patch: true, debug: true },
    })
    expect(result.data).toMatchObject({
      target: 'https://registry.example/root@latest',
      dryRun: true,
    })
    expect(logs).toEqual(['发布 root', '调试信息'])
  })

  it('往别的命令里加的子命令也用全名', async () => {
    const { result } = await runCommand(plugin, 'check versions', { packages: PACKAGES })
    expect(result).toEqual({ ok: true, data: ['root', '@x/ui'] })
  })

  it('config：传给 context.config，不写时是空对象', async () => {
    const generate = { source: 'git@example.com:team/templates.git', ref: 'v1' }
    const { result } = await runCommand(plugin, 'check settings', { config: { generate } })
    expect(result.data).toEqual({ generate })
    const { result: empty } = await runCommand(plugin, 'check settings')
    expect(empty.data).toEqual({})
  })

  it('子命令用全名「命令 子命令」，和命令行上的写法一样', async () => {
    const { result } = await runCommand(plugin, 'channel list')
    expect(result).toEqual({ ok: true, data: ['https://registry.example'], exitCode: 0 })
  })

  it('changedFiles：假的改动文件，workspace.affected() 按真实的规则算影响到的包，不碰 git', async () => {
    const packages = [...PACKAGES, { name: 'app', dir: 'apps/app', dependencies: ['@x/ui'] }]
    const changed = async (changedFiles?: string[]) => {
      const { result } = await runCommand(plugin, 'check changed', {
        packages,
        ...(changedFiles !== undefined && { changedFiles }),
      })
      return result.data
    }
    expect(await changed(['packages/ui/src/button.ts'])).toEqual({
      all: false,
      files: ['packages/ui/src/button.ts'],
      packages: ['@x/ui', 'app'],
    })
    expect(await changed(['pnpm-lock.yaml'])).toMatchObject({
      all: true,
      packages: ['root', '@x/ui', 'app'],
    })
    // 不写时当作什么都没改
    expect(await changed()).toEqual({ all: false, files: [], packages: [] })
  })

  it('run 抛的错和真实运行时一样归类：UsageError 保留自己的 code，返回值不对算插件出错', async () => {
    const outside = await failureOf(
      runCommand(plugin, 'publish', {
        args: { file: '../x.ts', tag: 'latest' },
        root: '/repo',
        packages: PACKAGES,
      }),
    )
    expect(outside).toBeInstanceOf(CliError)
    expect(outside).toMatchObject({ code: 'RELEASE_OUTSIDE', kind: 'usage' })

    const broken = await failureOf(runCommand(plugin, 'broken'))
    expect(broken).toMatchObject({ code: 'PLUGIN_INVALID_RESULT', kind: 'plugin' })
  })

  it('名字不对时列出可以执行的', async () => {
    await expect(runCommand(plugin, 'publsh')).rejects.toThrow(
      '插件「release」里没有 publsh 这条命令或子命令，可以执行的有：publish、channel list、broken、check versions、check changed、check settings。',
    )
  })
})
