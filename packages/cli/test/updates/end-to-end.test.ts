/**
 * 发版以后使用者那边发生的事，全部是真的：构建产物、pnpm 全局安装、伪终端里运行、后台进程查询。
 * 假的只有 registry 和更新日志（release.ts）。伪终端用 python3 的 pty，没有 python3 时跳过。
 */

import path from 'node:path'
import { spawn } from 'node:child_process'
import { rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { it, expect, describe, afterAll, beforeAll, onTestFinished } from 'vitest'

import type { FakeRegistry } from './release.ts'

import { project } from '../helpers.ts'
import { startRegistry } from './release.ts'
import { hasPython, waitUntil, humanEnvironment } from '../terminal.ts'

const CHANGELOG = '## 1.3.0\n\n- 三\n\n## 1.2.1\n\n- 二\n\n## 1.2.0\n\n- 一\n'

const PTY = 'import os, pty, sys; sys.exit(os.waitstatus_to_exitcode(pty.spawn(sys.argv[1:])))'

describe.skipIf(!hasPython)('发版 → 提示 → 更新 → 更新日志', () => {
  let registry: FakeRegistry
  beforeAll(async () => {
    registry = await startRegistry(project({}))
    registry.publish('1.2.0')
  })
  afterAll(() => {
    registry.close()
  })

  /** 异步起进程：假 registry 在这个进程里，同步等的话它响应不了 */
  function execute(
    command: string[],
    {
      cwd = registry.home,
      env: environment = {},
    }: { cwd?: string; env?: Record<string, string> } = {},
  ): Promise<{ exitCode: number | null; output: string }> {
    const [file = '', ...parameters] = command
    const child = spawn(file, parameters, {
      cwd,
      env: { ...humanEnvironment(), ...registry.env, NO_COLOR: '1', ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    const collect = (chunk: string): void => {
      output += chunk.replaceAll('\r\n', '\n')
    }
    child.stdout.setEncoding('utf8').on('data', collect)
    child.stderr.setEncoding('utf8').on('data', collect)
    return new Promise((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (exitCode) => {
        resolve({ exitCode, output })
      })
    })
  }

  /** 像人在终端里一样运行 ruleo */
  const ruleo = (argv: string[], options?: Parameters<typeof execute>[1]) =>
    execute(['python3', '-I', '-c', PTY, 'ruleo', ...argv], options)

  const stateDirectory = (): string => path.join(registry.home, '.ruleo/update')
  const state = (name: 'latest' | 'state'): Record<string, string> => {
    const file = path.join(stateDirectory(), `${name}.json`)
    return existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)
      : {}
  }
  /** 在原来的内容后面加几行，用例结束时还原 */
  const appendNpmrc = (content: string): void => {
    const file = path.join(registry.home, '.npmrc')
    const original = readFileSync(file, 'utf8')
    writeFileSync(file, `${original}${content}`)
    onTestFinished(() => {
      writeFileSync(file, original)
    })
  }
  const addGlobally = (version: string) =>
    execute(['pnpm', 'add', '--global', `${registry.name}@${version}`])

  it('后台查到新版本，下一次运行时提示；self-update 装好以后给出更新日志', async () => {
    const installed = await addGlobally('1.2.0')
    expect(installed.exitCode, installed.output).toBe(0)
    registry.publish('1.3.0', CHANGELOG)

    const first = await ruleo(['info', 'layers'])
    expect(first.exitCode, first.output).toBe(0)
    expect(first.output).not.toContain('新版本')
    await waitUntil(() => state('latest').latest === '1.3.0')

    const second = await ruleo(['info', 'layers'])
    expect(second.output).toContain('ruleo 有新版本！1.2.0 → 1.3.0')
    expect(second.output).toContain('更新请运行：ruleo self-update')

    const updated = await ruleo(['self-update'])
    expect(updated.exitCode, updated.output).toBe(0)
    expect(updated.output).toContain('$ pnpm add --global @ruleo/cli@1.3.0\n')
    expect(updated.output).toContain('ruleo 已更新：1.2.0 → 1.3.0\n')
    expect(updated.output).toMatch(/\n1\.3\.0\n {2}- 三\n\n1\.2\.1\n {2}- 二\n$/u)

    // 已经看过了，不再说一遍
    const after = await ruleo(['info', 'layers'])
    expect(after.output).not.toContain('ruleo 已更新')
    const latest = await ruleo(['self-update'])
    expect(latest.output).toContain('1.3.0 已经是最新版本。')
  })

  it('不经 self-update 更新（pnpm add -g）：下一条命令给出更新日志', async () => {
    registry.publish('1.4.0', `## 1.4.0\n\n- 四\n\n${CHANGELOG}`)
    await addGlobally('1.4.0')
    const { output } = await ruleo(['info', 'layers'])
    expect(output).toMatch(/\n\nruleo 已更新：1\.3\.0 → 1\.4\.0\n\n1\.4\.0\n {2}- 四\n$/u)
  })

  it('装在项目里：不代替使用者更新，给出的命令管用', async () => {
    const cwd = project({ 'package.json': { name: 'app', private: true } })
    await execute(['pnpm', 'add', '--save-dev', `${registry.name}@1.3.0`], { cwd })
    const environment = {
      PATH: [path.join(cwd, 'node_modules/.bin'), registry.env.PATH].join(path.delimiter),
    }
    const refused = await ruleo(['self-update'], { cwd, env: environment })
    expect(refused.exitCode, refused.output).toBe(2)
    const command = /^在 (?<directory>.+) 里运行 (?<line>pnpm update \S+)：/mu.exec(refused.output)
    expect(command?.groups).toEqual({
      directory: cwd,
      line: 'pnpm update @ruleo/cli@1.4.0',
    })
    const updated = await execute((command?.groups?.line ?? '').split(' '), { cwd })
    expect(updated.exitCode, updated.output).toBe(0)
    const manifest = readFileSync(path.join(cwd, 'node_modules/@ruleo/cli/package.json'), 'utf8')
    expect(JSON.parse(manifest)).toMatchObject({ version: '1.4.0' })
  })

  it('查不到（断网、源不对）：自己检查时报错，后台检查时什么都不说，当天不再重试', async () => {
    rmSync(stateDirectory(), { recursive: true })
    appendNpmrc(
      'registry=http://127.0.0.1:9/\n@ruleo:registry=http://127.0.0.1:9/\nfetch-retries=0\n',
    )
    const checked = await ruleo(['self-update', '--check'])
    expect(checked.exitCode).toBe(2)
    expect(checked.output).toContain(
      '运行 pnpm view @ruleo/cli 看看网络和 .npmrc 里的源对不对：查不到最新版本。\n',
    )
    const before = await ruleo(['info', 'layers'])
    expect(before.exitCode).toBe(0)
    expect(before.output).not.toContain('查不到')
    const { checkedAt } = state('state')
    expect(checkedAt).toBeDefined()
    await ruleo(['info', 'layers'])
    expect(state('state').checkedAt).toBe(checkedAt)
  })

  it('pnpm 不肯装（设了 minimumReleaseAge，版本太新）：按它的退出码退出，说明怎么办', async () => {
    registry.publish('1.5.0')
    appendNpmrc('minimum-release-age=1440\n')
    const { exitCode, output } = await ruleo(['self-update'])
    expect(exitCode, output).toBe(1)
    expect(output).toContain('$ pnpm add --global @ruleo/cli@1.5.0\n')
    expect(output).toContain('没有更新，原因见上面 pnpm 的输出')
    expect(output).not.toContain('ruleo 已更新')
  })

  it('包里没有更新日志（现在发布的就是这样）：self-update 说过以后不再说一遍', async () => {
    await addGlobally('1.4.0')
    await ruleo(['info', 'layers'])
    const updated = await ruleo(['self-update'])
    expect(updated.output).toContain('ruleo 已更新：1.4.0 → 1.5.0')
    const after = await ruleo(['info', 'layers'])
    expect(after.output).not.toContain('ruleo 已更新')
  })

  it('用 npm 全局安装的：不用 pnpm 另装一份，说明该怎么更新', async () => {
    const prefix = path.join(registry.home, 'npm')
    const installed = await execute([
      'npm',
      'install',
      '--global',
      '--prefix',
      prefix,
      `${registry.name}@1.3.0`,
    ])
    expect(installed.exitCode, installed.output).toBe(0)
    const environment = { PATH: [path.join(prefix, 'bin'), registry.env.PATH].join(path.delimiter) }
    const { exitCode, output } = await ruleo(['self-update'], { env: environment })
    expect(exitCode, output).toBe(2)
    expect(output).toContain('用当初安装它的方式更新，如 npm install -g @ruleo/cli@1.5.0')
    expect(output).not.toContain('$ pnpm add')
  })
})
