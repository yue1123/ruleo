/** deps 的测试共用：不联网。PATH 最前面放一个假的 pnpm，按仓库里的 fake-registry.json 回答 */

import path from 'node:path'
import { chmodSync } from 'node:fs'

import type { FileContent } from '../helpers.ts'
import type { CliRun, RunCliOptions } from '../../src/testing.ts'

import { read, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'

export interface Registry {
  /** pnpm outdated 列出的：名字 → 最新版本 */
  latest: Record<string, string>
  /** pnpm view 列出的：名字 → 版本 → 它的 package.json，`time` 是发布时间。不写时只有最新版本 */
  versions?: Record<string, Record<string, Record<string, unknown>>>
  /** pnpm view 查不到的 */
  unviewable?: string[]
  /** pnpm 的设置，pnpm config get 读 */
  settings?: Record<string, unknown>
  /** 最新版本的 peerDependencies、engines */
  manifests?: Record<string, Record<string, unknown>>
  /** pnpm 没给出新版本的 package.json */
  isManifestMissing?: boolean
  /** pnpm outdated 失败时的报错 */
  queryError?: string
  /** pnpm 打在 stdout 里、JSON 前面的内容 */
  noise?: string
  /** pnpm install 一直不结束，被中断后过这么多毫秒再写一次 lockfile 才退出 */
  stopDelay?: number
  /** pnpm install 失败时的报错 */
  installError?: string
}

/** 收到的命令记在 calls.log；install 改一下 lockfile，用来看失败时有没有还原 */
const FAKE_PNPM = String.raw`#!/usr/bin/env node
const fs = require('node:fs')
const [command, ...rest] = process.argv.slice(2)
const registry = JSON.parse(fs.readFileSync('fake-registry.json', 'utf8'))
fs.appendFileSync('calls.log', [command, ...rest].join(' ') + '\n')
if (command === 'outdated') {
  if (registry.queryError) {
    console.error(registry.queryError)
    process.exit(1)
  }
  // 和真的一样：写了名字的只查这几个
  const names = rest.slice(rest.indexOf('json') + 1)
  const listed = Object.entries(registry.latest).filter(([name]) => names.includes(name))
  // 和真的一样：写了 --long 才带上新版本的 package.json
  const entries = listed.map(([name, latest]) => [
    name,
    rest.includes('--long') && !registry.isManifestMissing
      ? { latest, latestManifest: { name, version: latest, ...registry.manifests?.[name] } }
      : { latest },
  ])
  if (registry.noise) console.log(registry.noise)
  console.log(JSON.stringify(Object.fromEntries(entries)))
  process.exitCode = entries.length > 0 ? 1 : 0
} else if (command === 'config') {
  const value = registry.settings?.[rest[1]]
  if (value !== undefined) console.log(JSON.stringify(value))
} else if (command === 'view') {
  const [target] = rest
  const at = target.indexOf('@', 1)
  const name = at === -1 ? target : target.slice(0, at)
  const versions = registry.versions?.[name] ?? { [registry.latest[name]]: {} }
  if (registry.unviewable?.includes(name)) {
    console.error('npm error code E404')
    process.exit(1)
  }
  if (at === -1) {
    const time = Object.entries(versions).map(([version, { time }]) => [version, time])
    const list = Object.keys(versions)
    // 和真的一样：只有一个版本时不是数组
    console.log(JSON.stringify({ versions: list.length === 1 ? list[0] : list, time: Object.fromEntries(time) }))
  } else {
    const version = target.slice(at + 1)
    console.log(JSON.stringify({ version, ...versions[version], time: undefined }))
  }
} else if (command === 'install') {
  fs.appendFileSync('pnpm-lock.yaml', '# installed\n')
  // 每个包各有一份 lockfile 的仓库
  if (fs.existsSync('packages/a/pnpm-lock.yaml')) {
    fs.appendFileSync('packages/a/pnpm-lock.yaml', '# installed\n')
  }
  if (registry.stopDelay) {
    process.on('SIGTERM', () => {
      setTimeout(() => {
        fs.appendFileSync('pnpm-lock.yaml', '# late\n')
        fs.writeFileSync('stopped', '')
        process.exit(1)
      }, registry.stopDelay)
    })
    fs.writeFileSync('installing', '')
    setInterval(() => {}, 1000)
  }
  if (registry.installError) {
    console.error(registry.installError)
    process.exitCode = 1
  }
}
`

/** 建一个 monorepo，`installed` 是各包 node_modules 里装的（目录 → 名字 → package.json） */
export function repository(
  registry: Registry,
  files: Record<string, FileContent>,
  installed: Record<string, Record<string, Record<string, unknown>>> = {},
): string {
  const modules = Object.entries(installed).flatMap(([directory, manifests]) =>
    Object.entries(manifests).map(([name, manifest]) => [
      path.posix.join(directory, 'node_modules', name, 'package.json'),
      manifest,
    ]),
  )
  const root = project({
    'package.json': { name: 'root', private: true },
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'pnpm-lock.yaml': '# lock\n',
    'fake-registry.json': { ...registry },
    'bin/pnpm': FAKE_PNPM,
    // 假的 pnpm 是 CommonJS，不受上层 package.json 的 type 影响
    'bin/package.json': { type: 'commonjs' },
    ...files,
    ...(Object.fromEntries(modules) as Record<string, FileContent>),
  })
  chmodSync(path.join(root, 'bin/pnpm'), 0o755)
  return root
}

export function runDependencies(
  cwd: string,
  parameters: string[],
  options: Pick<RunCliOptions, 'signal' | 'stdoutIsTTY' | 'terminal'> = {},
): Promise<CliRun> {
  const PATH = `${path.join(cwd, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`
  return runCli(['deps', ...parameters], {
    cwd,
    env: { PATH, HOME: process.env.HOME },
    ...options,
  })
}

export { read, dataOf } from '../helpers.ts'

/** 某个包 package.json 的 dependencies */
export function dependenciesOf(root: string, directory: string): unknown {
  const manifest = JSON.parse(read(root, `${directory}/package.json`)) as Record<string, unknown>
  return manifest.dependencies
}
