/**
 * 构建产物：发布出去的是 tsdown 打包的 dist/，入口、分块和仓库里直接跑源码时不一样。
 * 构建到临时目录后真实运行一遍。不安装依赖，只把 turbo-discover 要用的 jsonc-parser 链接过去
 * （打包后装进临时项目的测试在实施方案的阶段 5）。
 * `info layers` 要读项目里装的 @ruleo/depcruise-config，那个包也按发布的形态构建一份放进临时项目。
 */

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { it, expect, describe, beforeAll } from 'vitest'
import {
  mkdirSync,
  existsSync,
  symlinkSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'

import { project, workspace, packageJson, PACKAGE_ROOT } from './helpers.ts'
import { EMPTY, depcruiseConfig, sharedPackageDirectory } from './info/helpers.ts'

/** 构建到哪个临时目录，beforeAll 里填 */
const build = { directory: '' }

function run(
  cwd: string,
  ...argv: string[]
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [path.join(build.directory, 'bin.mjs'), ...argv], {
    cwd,
    encoding: 'utf8',
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

beforeAll(() => {
  build.directory = path.join(project({}), 'dist')
  const tsdown = path.join(PACKAGE_ROOT, 'node_modules/.bin/tsdown')
  const result = spawnSync(tsdown, ['--out-dir', build.directory], {
    cwd: PACKAGE_ROOT,
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`构建失败：\n${result.stdout}${result.stderr}`)
  const modules = path.join(path.dirname(build.directory), 'node_modules')
  mkdirSync(modules)
  symlinkSync(
    realpathSync(path.join(PACKAGE_ROOT, 'node_modules/jsonc-parser')),
    path.join(modules, 'jsonc-parser'),
  )
}, 60_000)

describe('构建产物', () => {
  it('package.json 发布时指向的文件都构建出来了', () => {
    const { publishConfig } = JSON.parse(
      readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
    ) as {
      publishConfig: {
        bin: Record<string, string>
        exports: Record<string, Record<string, string>>
      }
    }
    const files = [
      ...Object.values(publishConfig.bin),
      ...Object.values(publishConfig.exports).flatMap((entry) => Object.values(entry)),
    ]
    expect(files).toHaveLength(5)
    for (const file of files) {
      const built = path.join(build.directory, path.relative('dist', file))
      expect(existsSync(built), file).toBe(true)
    }
    expect(
      readFileSync(path.join(build.directory, 'bin.mjs'), 'utf8').startsWith(
        '#!/usr/bin/env node\n',
      ),
    ).toBe(true)
  })

  it('用产物的插件 API 写插件，用产物的入口运行', () => {
    const api = pathToFileURL(path.join(build.directory, 'index.mjs')).href
    const cwd = project({
      'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }),
      'ruleo.config.ts': `
import { defineRun, UsageError, defineConfig, definePlugin, defineArguments } from '${api}'

const sayArguments = defineArguments({ positionals: [{ name: 'word', description: '说什么', required: true }] })
const say = definePlugin({
  name: 'say',
  apiVersion: 1,
  commands: {
    say: { description: '说一句', args: sayArguments, run: async () => ({ run: defineRun<typeof sayArguments, { prefix: string }>(({ args, options }) => ({ ok: true, text: options.prefix + args.word })) }) },
    // 插件用的 UsageError 和内核不在同一个文件里，内核也要认得出
    refuse: { description: '报使用者能修的错', run: async () => ({ run: () => { throw new UsageError('换个说法。', { code: 'SAY_REFUSED' }) } }) },
    crash: { description: '出错', run: async () => ({ run: () => { throw new Error('炸了') } }) },
  },
})

export default defineConfig({ plugins: [say({ prefix: '> ' })] })
`,
    })
    expect(run(cwd, 'say', 'hello')).toEqual({
      status: 0,
      stdout: '✓ say（say）\n> hello\n',
      stderr: '',
    })
    expect(run(cwd, 'check')).toMatchObject({ status: 0 })

    const refused = run(cwd, 'refuse', '--json')
    expect(JSON.parse(refused.stdout)).toMatchObject({
      error: { code: 'SAY_REFUSED', kind: 'usage' },
    })

    // --debug 时打开 source map：堆栈指回 .ts 源码，而不是打包后的 main-xxx.mjs
    const crashed = run(cwd, 'crash', '--debug')
    expect(crashed.status).toBe(2)
    expect(crashed.stderr).toMatch(/at cliError \(.*src\/core\/errors\.ts:\d+:\d+\)/u)
  })

  it('内置插件的 run 模块都打进了产物：turbo-discover 和 check 的子命令能运行', () => {
    const cwd = workspace({
      'turbo.json': { tasks: { lint: {}, 'lint:fix': {} } },
      'packages/a/package.json': packageJson('a', {
        lint: `node -e "console.error('a 的 lint 报错'); process.exit(1)"`,
        'lint:fix': 'eslint . --fix',
      }),
    })
    const discovered = run(cwd, 'turbo-discover', '--check')
    expect(discovered.status).toBe(1)
    expect(discovered.stdout).toContain('a#lint:fix  有副作用')

    const checked = run(cwd, 'check')
    expect(checked.stderr).toBe('')
    expect(checked.status).toBe(1)
    expect(checked.stdout).toContain('✗ check lint（check）')
    expect(checked.stdout).toContain('    a 的 lint 报错')
    expect(checked.stdout).toContain(
      '✓ check knip（check）\n  跳过：根目录的 package.json 没有 knip 脚本',
    )
    expect(checked.stdout).toContain('✗ check turbo（turbo-discover）')
  })

  it('info layers 读得出按发布形态装进项目的 @ruleo/depcruise-config', () => {
    const cwd = project({
      'package.json': JSON.stringify({ name: 'installed', type: 'module' }),
      '.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'vue' }`),
      'src/api/user.ts': EMPTY,
    })
    // 和使用方装到的一样：tsdown 构建的 dist/，exports 是 publishConfig 里的那份（pnpm pack 会这样改写）。
    // 不用 pnpm pack：它在共享包自己的目录里构建，和那个包的用例同时跑会互相覆盖
    const source = sharedPackageDirectory()
    const installed = path.join(cwd, 'node_modules/@ruleo/depcruise-config')
    const built = spawnSync(
      path.join(source, 'node_modules/.bin/tsdown'),
      ['--out-dir', path.join(installed, 'dist')],
      { cwd: source, encoding: 'utf8' },
    )
    if (built.status !== 0) throw new Error(`构建失败：\n${built.stdout}${built.stderr}`)
    const manifest = JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8')) as {
      type: string
      publishConfig: { exports: Record<string, Record<string, string>> }
    }
    const { exports } = manifest.publishConfig
    const entries = Object.values(exports['.'] ?? {})
    for (const file of entries) {
      expect(existsSync(path.join(installed, file)), file).toBe(true)
    }
    writeFileSync(
      path.join(installed, 'package.json'),
      JSON.stringify({ name: '@ruleo/depcruise-config', type: manifest.type, exports }),
    )

    const { status, stdout, stderr } = run(cwd, 'info', 'layers', '--json')
    expect(stderr).toBe('')
    expect(status).toBe(0)
    const { items } = JSON.parse(stdout) as {
      items: { data: { packages: { layers: { name: string; directories: unknown }[] }[] } }[]
    }
    expect(items[0]).toMatchObject({
      name: 'info layers',
      status: 'ok',
      data: { packages: [{ config: '.dependency-cruiser.ts', framework: 'vue' }] },
    })
    const api = items[0]?.data.packages[0]?.layers.find((layer) => layer.name === 'api')
    expect(api?.directories).toEqual([{ path: 'src/api', exists: true }])
  }, 60_000)

  it('run 的模块也打进了产物：能列出脚本、把终端交给脚本并按它的退出码退出', () => {
    const cwd = workspace({ 'packages/a/package.json': packageJson('a', { fail: 'exit 3' }) })
    const listed = run(cwd, 'run', '--json')
    expect(listed.status).toBe(0)
    expect(JSON.parse(listed.stdout)).toMatchObject({
      items: [{ data: [{ package: 'a', dir: 'packages/a', script: 'fail', command: 'exit 3' }] }],
    })

    const failed = run(path.join(cwd, 'packages/a'), 'run', 'a', 'fail')
    expect(failed.status).toBe(3)
    expect(failed.stderr.split('\n', 1)[0]).toBe('$ pnpm --filter a run fail')
  })

  it('testing 入口能在产物里用', () => {
    const cwd = project({})
    const script = path.join(cwd, 'use-testing.mjs')
    writeFileSync(
      script,
      `
import { runCli } from '${pathToFileURL(path.join(build.directory, 'testing.mjs')).href}'

const { exitCode, stdout } = await runCli(['--help'], { cwd: process.cwd() })
console.log(JSON.stringify({ exitCode, hasCheck: stdout.includes('check') }))
`,
    )
    const result = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' })
    expect(JSON.parse(result.stdout)).toEqual({ exitCode: 0, hasCheck: true })
  })
})
