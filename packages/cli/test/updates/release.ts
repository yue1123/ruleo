/**
 * 模拟发版：真实的发布流程和更新日志的生成还没有，这里在本机起一个假的 registry，
 * 想要哪个版本就「发布」哪个，日志随手写。端到端用例和手动试用的 simulate.ts 共用。
 *
 * 发布的是真实的构建产物，只有两处和将来的不同：依赖全部打进产物（安装时不用联网），CHANGELOG.md 是假的。
 * 家目录、pnpm 的全局目录都在临时目录里，不碰这台机器上真正的 ~/.ruleo、~/.npmrc 和全局安装的包。
 */

import type { AddressInfo } from 'node:net'

import path from 'node:path'
import { build } from 'tsdown'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const PACKAGE_ROOT = path.join(import.meta.dirname, '../..')

/** 模拟的 brew、volta：这台机器上不能、也没有装真的 */
export const MOCKS = path.join(import.meta.dirname, 'mocks')

/** 手动试用（simulate.ts、tour.ts）发布的更新日志 */
export const DEMO_CHANGELOG = `# @ruleo/cli

## 1.3.0

### 新功能

- 新增 ruleo self-update：更新 ruleo 自己，更新后显示更新日志
- 有新版本时在命令结果后面提示，按安装方式给出更新命令

## 1.2.1

### 修复

- check --changed 不再漏掉未跟踪的文件

## 1.2.0

- 第一个版本
`

/** 1.2.0 发布时，日志里只有它自己 */
export const DEMO_CHANGELOG_1_2_0 = DEMO_CHANGELOG.slice(DEMO_CHANGELOG.indexOf('## 1.2.0'))

export interface FakeRegistry {
  /** 发布一个版本，成为 latest；`changelog` 是整份 CHANGELOG.md，不写时包里没有这个文件 */
  publish: (version: string, changelog?: string) => void
  /** 在这个环境里运行命令用的环境变量：家目录、全局目录和 PATH 都指到临时目录 */
  env: Record<string, string>
  /** 把这几个目录放到 `env.PATH` 前面，返回 `{ PATH }`：让某个包管理器装的 ruleo 先被找到 */
  withPath: (...directories: string[]) => { PATH: string }
  /** 包名 */
  name: string
  home: string
  close: () => void
}

/** `directory` 是空的临时目录，由调用方删除 */
export async function startRegistry(directory: string): Promise<FakeRegistry> {
  const { name, engines } = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
  ) as { name: string; engines: Record<string, string> }
  const distribution = path.join(directory, 'dist')
  await build({
    cwd: PACKAGE_ROOT,
    entry: ['src/bin.ts'],
    format: 'esm',
    platform: 'node',
    dts: false,
    outDir: distribution,
    logLevel: 'error',
    deps: { alwaysBundle: [/./u], onlyBundle: false },
  })

  const tarballs = new Map<string, Buffer>()
  const versions: Record<string, unknown> = {}
  /** 每个版本的发布时间，pnpm 的 minimumReleaseAge 看它 */
  const time: Record<string, string> = {}
  let latest = ''

  const server = createServer((request, response) => {
    const url = decodeURIComponent(request.url ?? '')
    const tarball = tarballs.get(url)
    if (tarball !== undefined) {
      response.end(tarball)
      return
    }
    if (url !== `/${name}`) {
      response.writeHead(404).end('{}')
      return
    }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ name, 'dist-tags': { latest }, versions, time }))
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

  const home = path.join(directory, 'home')
  const pnpmHome = path.join(directory, 'pnpm')
  mkdirSync(home)
  mkdirSync(pnpmHome)
  // 用仓库固定的 pnpm：换了家目录以后，corepack 会去下载最新版
  const { packageManager } = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, '../../package.json'), 'utf8'),
  ) as { packageManager: string }
  writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ packageManager }))
  // 按 scope 配源，和团队的私有源一样；其他包的请求也不会发出去
  const [scope = ''] = name.split('/', 1)
  writeFileSync(
    path.join(home, '.npmrc'),
    `registry=${origin}/\n${scope}:registry=${origin}/\nupdate-notifier=false\nmanage-package-manager-versions=false\n`,
  )

  return {
    publish: (version, changelog) => {
      const staging = path.join(directory, version, 'package')
      mkdirSync(staging, { recursive: true })
      cpSync(distribution, path.join(staging, 'dist'), { recursive: true })
      const manifest = { name, version, type: 'module', bin: { ruleo: './dist/bin.mjs' }, engines }
      writeFileSync(path.join(staging, 'package.json'), JSON.stringify(manifest))
      if (changelog !== undefined) writeFileSync(path.join(staging, 'CHANGELOG.md'), changelog)
      const file = path.join(directory, `${version}.tgz`)
      // 和 npm pack 一样用 ustar：macOS 的 tar 默认带扩展属性的头，yarn 1 解包时会卡住不动
      execFileSync(
        'tar',
        ['--format=ustar', '-czf', file, '-C', path.dirname(staging), 'package'],
        {
          env: { ...process.env, COPYFILE_DISABLE: '1' },
        },
      )
      const content = readFileSync(file)
      const url = `/${name}/-/${version}.tgz`
      tarballs.set(url, content)
      versions[version] = {
        ...manifest,
        dist: {
          tarball: `${origin}${url}`,
          integrity: `sha512-${createHash('sha512').update(content).digest('base64')}`,
        },
      }
      time[version] = new Date().toISOString()
      time.modified = time[version]
      latest = version
    },
    env: {
      HOME: home,
      PNPM_HOME: pnpmHome,
      COREPACK_HOME: process.env.COREPACK_HOME ?? path.join(homedir(), '.cache/node/corepack'),
      PATH: [pnpmHome, process.env.PATH ?? ''].join(path.delimiter),
    },
    withPath: (...directories) => ({
      PATH: [...directories, pnpmHome, process.env.PATH ?? ''].join(path.delimiter),
    }),
    name,
    home,
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
