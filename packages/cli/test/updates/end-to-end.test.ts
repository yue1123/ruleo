/**
 * 发版以后使用者那边发生的事，全部是真的：构建产物、pnpm 全局安装、伪终端里运行、后台进程查询。
 * 假的只有 registry 和更新日志（release.ts）。伪终端用 python3 的 pty，没有 python3 时跳过。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { it, expect, describe, afterAll, beforeAll, onTestFinished } from 'vitest'
import { rmSync, mkdirSync, existsSync, symlinkSync, readFileSync, writeFileSync } from 'node:fs'

import type { FakeRegistry } from './release.ts'

import { project } from '../helpers.ts'
import { MOCKS, startRegistry } from './release.ts'
import { hasPython, waitUntil, inTerminal, isInstalled, humanEnvironment } from '../terminal.ts'

const CHANGELOG = '## 1.3.0\n\n- 三\n\n## 1.2.1\n\n- 二\n\n## 1.2.0\n\n- 一\n'

const hasBun = isInstalled('bun')
/** yarn 1 经 corepack 运行，在仓库外面问一次版本：corepack 缓存里没有时不联网下载 */
const yarnVersion = spawnSync('yarn', ['--version'], {
  cwd: tmpdir(),
  encoding: 'utf8',
  env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', COREPACK_ENABLE_NETWORK: '0' },
})
const hasYarn = yarnVersion.status === 0 && yarnVersion.stdout.startsWith('1.')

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
    execute(inTerminal(['ruleo', ...argv]), options)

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
    const refused = await ruleo(['self-update'], {
      cwd,
      env: registry.withPath(path.join(cwd, 'node_modules/.bin')),
    })
    expect(refused.exitCode, refused.output).toBe(2)
    // 不从行首匹配：前面可能是查最新版本时转圈留下的控制字符
    const command = /在 (?<directory>\/\S+) 里运行 (?<line>pnpm update \S+)：/u.exec(refused.output)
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
    // 端口没人听：连不上，先说检查网络和 VPN
    expect(checked.output).toContain(
      '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 127.0.0.1。\n查不到最新版本，问的是 pnpm view @ruleo/cli dist-tags.latest。\n',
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

  /**
   * 用别的包管理器全局装一份 1.3.0，self-update 应当给出它自己的命令；照着运行，装上的就是最新版本。
   * `install` 是完整的安装命令，`bin` 是装好的命令行在哪些目录；`environment` 把这个包管理器的全局目录
   * 指到临时目录，装和更新都不碰这台机器上真的全局目录。`release` 在装好以后、检查新版本之前调用
   */
  async function updateWith(
    install: string[],
    {
      bin,
      environment: globalDirectory = {},
      cwd = registry.home,
      release,
    }: {
      bin: string[]
      environment?: Record<string, string>
      cwd?: string
      release?: () => Promise<void> | void
    },
  ): Promise<string> {
    const environment = { ...globalDirectory, ...registry.withPath(...bin) }
    const installed = await execute(install, { cwd, env: environment })
    expect(installed.exitCode, installed.output).toBe(0)
    await release?.()
    const refused = await ruleo(['self-update'], { env: environment })
    expect(refused.exitCode, refused.output).toBe(2)
    expect(refused.output).not.toContain('$ pnpm add')
    const matched = /运行 (?<line>[^\n]+?)：ruleo 是用这个包管理器全局安装的/u.exec(refused.output)
    const command = matched?.groups?.line
    expect(command, refused.output).toBeDefined()
    const updated = await execute((command ?? '').split(' '), { cwd, env: environment })
    expect(updated.exitCode, updated.output).toBe(0)
    const latest = await ruleo(['self-update', '--check', '--json'], { env: environment })
    expect(latest.output).toMatch(/"current": ?"1\.5\.0"/u)
    return command ?? ''
  }

  const OLD = () => `${registry.name}@1.3.0`

  it('用 npm 全局安装的：给出 npm 的命令，照着运行能更新', async () => {
    const prefix = path.join(registry.home, 'npm')
    const command = await updateWith(['npm', 'install', '--global', OLD()], {
      bin: [path.join(prefix, 'bin')],
      environment: { NPM_CONFIG_PREFIX: prefix },
    })
    expect(command).toBe('npm install --global @ruleo/cli@1.5.0')
  })

  it.skipIf(!hasBun)('用 bun 全局安装的：给出 bun 的命令，照着运行能更新', async () => {
    // 不放在家目录下：家目录在假 registry 的目录里，那里有 package.json，bun 会把它当成项目根目录装进去
    const bunInstall = path.join(project({}), '.bun')
    const command = await updateWith(['bun', 'add', '--global', OLD()], {
      bin: [path.join(bunInstall, 'bin')],
      environment: { BUN_INSTALL: bunInstall },
    })
    expect(command).toBe('bun add --global @ruleo/cli@1.5.0')
  })

  it.skipIf(!hasYarn)('用 yarn 1 全局安装的：给出 yarn 的命令，照着运行能更新', async () => {
    // 命令行的目录放在 .bin 的上一级（prefix），写进临时家目录的 .yarnrc；全局包本来就在 ~/.config/yarn/global
    const prefix = path.join(registry.home, 'yarn')
    writeFileSync(path.join(registry.home, '.yarnrc'), `prefix "${prefix}"\n`)
    const command = await updateWith(['yarn', 'global', 'add', OLD()], {
      bin: [path.join(prefix, 'bin')],
      // 不在假 registry 的目录下运行：corepack 看到上级 package.json 写的是 pnpm 会拒绝
      cwd: project({}),
    })
    expect(command).toBe('yarn global add @ruleo/cli@1.5.0')
  })

  /**
   * Homebrew、Volta 用 mocks/ 里模拟的命令：真的 brew 要往 /opt/homebrew 写，Volta 这台机器上没装。
   * 模拟的命令照它们的目录布局用 npm 装，ruleo 按路径认出来；更新时运行 ruleo 给出的那条命令
   */
  it('用 Homebrew 安装的：按 formula 的版本提示，formula 更新以后照 brew upgrade 能更新', async () => {
    const prefix = path.join(project({}), 'homebrew')
    const formula = (version: string): void => {
      mkdirSync(path.join(prefix, 'formula'), { recursive: true })
      writeFileSync(path.join(prefix, 'formula/ruleo'), version)
    }
    formula('1.3.0')
    const environment = { HOMEBREW_PREFIX: prefix }
    const command = await updateWith(['brew', 'install', 'ruleo'], {
      bin: [path.join(prefix, 'bin'), MOCKS],
      environment,
      release: async () => {
        // registry 上已经是 1.5.0，tap 里的 formula 还是 1.3.0：brew 升不上去，不算有新版本
        const lagging = await ruleo(['self-update', '--check'], {
          env: { ...environment, ...registry.withPath(path.join(prefix, 'bin'), MOCKS) },
        })
        expect(lagging.output).toContain('1.3.0 已经是最新版本。')
        formula('1.5.0')
      },
    })
    expect(command).toBe('brew upgrade ruleo')
  })

  it('用 Volta 安装的：给出 volta install，照着运行能更新', async () => {
    const voltaHome = path.join(project({}), '.volta')
    const command = await updateWith(['volta', 'install', OLD()], {
      bin: [path.join(voltaHome, 'bin'), MOCKS],
      environment: { VOLTA_HOME: voltaHome },
    })
    expect(command).toBe('volta install @ruleo/cli@1.5.0')
  })

  it('没装 pnpm：改问 npm，照样查得到新版本、给出提示', async () => {
    const prefix = path.join(registry.home, 'npm-only')
    // 只放 node、npm 和伪终端要的 python3：PATH 里找不到 pnpm
    const tools = path.join(project({}), 'bin')
    mkdirSync(tools)
    for (const tool of ['node', 'npm', 'python3']) {
      const found = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' })
      symlinkSync(found.stdout.trim(), path.join(tools, tool))
    }
    const environment = {
      NPM_CONFIG_PREFIX: prefix,
      PATH: [path.join(prefix, 'bin'), tools, '/usr/bin', '/bin'].join(path.delimiter),
    }
    const installed = await execute(['npm', 'install', '--global', OLD()], { env: environment })
    expect(installed.exitCode, installed.output).toBe(0)
    const checked = await ruleo(['self-update', '--check'], { env: environment })
    expect(checked.output).toContain('有新版本：1.3.0 → 1.5.0')
    rmSync(stateDirectory(), { recursive: true, force: true })
    await ruleo(['info', 'layers'], { env: environment })
    await waitUntil(() => state('latest').latest === '1.5.0')
    const { output } = await ruleo(['info', 'layers'], { env: environment })
    expect(output).toContain('更新请运行：npm install --global @ruleo/cli@1.5.0')
  })

  /** 临时运行：ruleo 不是装好的，下次写上版本号就是新的；也没有新版本的提示 */
  async function runTemporarily(runner: string[]): Promise<void> {
    // 不在假 registry 的目录下运行：pnpm dlx、npx 都会认上级的 package.json
    const cwd = project({})
    const target = `${registry.name}@1.4.0`
    const run = (argv: string[]) => execute(inTerminal([...runner, target, ...argv]), { cwd })
    const refused = await run(['self-update'])
    expect(refused.exitCode, refused.output).toBe(2)
    expect(refused.output).toContain('下次运行时写上版本，如 npx @ruleo/cli@1.5.0')
    const { output } = await run(['info', 'layers'])
    expect(output).not.toContain('新版本')
  }

  it.each([
    ['npx', ['npx', '--yes']],
    ['pnpm dlx', ['pnpm', 'dlx']],
  ])('%s 临时运行：不提示，self-update 说明下次怎么用新版本', async (_, runner) => {
    await runTemporarily(runner)
  })

  it.skipIf(!hasBun)('bunx 临时运行：不提示，self-update 说明下次怎么用新版本', async () => {
    await runTemporarily(['bunx'])
  })
})
