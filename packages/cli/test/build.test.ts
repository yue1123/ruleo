/**
 * 构建产物：发布出去的是 tsdown 打包的 dist/，入口、分块和仓库里直接跑源码时不一样。
 * 构建到临时目录后真实运行一遍（本包没有运行时依赖，不用安装）。
 */

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { it, expect, describe, beforeAll } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { project, PACKAGE_ROOT } from './helpers.ts'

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
})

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
