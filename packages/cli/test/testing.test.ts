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
    broken: {
      description: '返回值不对',
      run: () =>
        Promise.resolve({ run: defineRun(() => ({ ok: true, text: 1 as unknown as string })) }),
    },
  },
  items: {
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

  it('单项用全名', async () => {
    const { result } = await runCommand(plugin, 'check.versions', { packages: PACKAGES })
    expect(result).toEqual({ ok: true, data: ['root', '@x/ui'] })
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
      '插件「release」里没有 publsh 这条命令或单项，可以执行的有：publish、broken、check.versions。',
    )
  })
})
