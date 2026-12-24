/**
 * 全局安装的 ruleo 是哪个包管理器装的。路径是各包管理器默认设置下的位置（pnpm 10、npm、yarn 1、bun
 * 在 end-to-end.test.ts 里真实安装过；pnpm 11 以后、Windows 上的照文档写，没有实测）。
 */

import { it, expect, describe } from 'vitest'

import type { GlobalManager } from '../../src/index.ts'

import {
  latestQueries,
  globalInstall,
  globalUpdateCommand,
} from '../../src/core/updates/install.ts'

const PACKAGE = '@ruleo/cli'

/** 各包管理器全局安装时包目录的位置 */
const GLOBAL_PATHS: [title: string, directory: string, manager: GlobalManager | undefined][] = [
  [
    'pnpm 10',
    `/Users/a/Library/pnpm/global/5/.pnpm/@ruleo+cli@1.2.0/node_modules/${PACKAGE}`,
    'pnpm',
  ],
  [
    'pnpm，Linux',
    `/home/a/.local/share/pnpm/global/5/.pnpm/@ruleo+cli@1.2.0/node_modules/${PACKAGE}`,
    'pnpm',
  ],
  [
    'pnpm，Windows',
    String.raw`C:\Users\a\AppData\Local\pnpm\global\5\.pnpm\x\node_modules\@ruleo\cli`,
    'pnpm',
  ],
  [
    '项目里用 pnpm 装的（路径里也有 .pnpm）：不算 pnpm 全局',
    `/Users/a/app/node_modules/.pnpm/@ruleo+cli@1.2.0/node_modules/${PACKAGE}`,
    undefined,
  ],
  ['npm', `/usr/local/lib/node_modules/${PACKAGE}`, 'npm'],
  ['npm，Homebrew 装的 Node', `/opt/homebrew/lib/node_modules/${PACKAGE}`, 'npm'],
  [
    'npm，fnm 装的 Node',
    `/Users/a/.local/share/fnm/node-versions/v24.15.0/installation/lib/node_modules/${PACKAGE}`,
    'npm',
  ],
  ['npm，Windows', String.raw`C:\Users\a\AppData\Roaming\npm\node_modules\@ruleo\cli`, 'npm'],
  [
    'npm，Windows 上前缀是 Node 的安装目录',
    String.raw`C:\Program Files\nodejs\node_modules\@ruleo\cli`,
    'npm',
  ],
  [
    'npm，nvm-windows',
    String.raw`C:\Users\a\AppData\Roaming\nvm\v20.11.0\node_modules\@ruleo\cli`,
    'npm',
  ],
  ['yarn', `/Users/a/.config/yarn/global/node_modules/${PACKAGE}`, 'yarn'],
  [
    'yarn，Windows',
    String.raw`C:\Users\a\AppData\Local\Yarn\Data\global\node_modules\@ruleo\cli`,
    'yarn',
  ],
  ['bun', `/Users/a/.bun/install/global/node_modules/${PACKAGE}`, 'bun'],
  ['volta', `/Users/a/.volta/tools/image/packages/${PACKAGE}/lib/node_modules/${PACKAGE}`, 'volta'],
  ['Homebrew', `/opt/homebrew/Cellar/ruleo/1.2.0/libexec/lib/node_modules/${PACKAGE}`, 'brew'],
  ['认不出来', `/opt/tools/ruleo/node_modules/${PACKAGE}`, undefined],
]

/** 认得出的包管理器。写成 Record：GlobalManager 加了一个而这里没写，类型检查会报；写了而上面没有它的路径，下面的用例会报 */
const MANAGERS: Record<GlobalManager, true> = {
  pnpm: true,
  npm: true,
  yarn: true,
  bun: true,
  volta: true,
  brew: true,
}

describe('认出包管理器', () => {
  it.each(GLOBAL_PATHS)('%s', (_, directory, manager) => {
    expect(globalInstall(directory)).toEqual({ install: 'global', manager })
  })

  it('每个包管理器都有路径', () => {
    const covered = new Set(GLOBAL_PATHS.map((row) => row[2]))
    expect(
      Object.keys(MANAGERS).filter((manager) => !covered.has(manager as GlobalManager)),
      '在 GLOBAL_PATHS 里给这几个包管理器各加一个全局安装的路径（Windows 上不一样的也加）',
    ).toEqual([])
  })

  it.each([
    ['npx', `/Users/a/.npm/_npx/0123abcd/node_modules/${PACKAGE}`],
    ['pnpm dlx', `/Users/a/Library/Caches/pnpm/dlx/abc/def/node_modules/${PACKAGE}`],
    ['pnpm dlx，旧版本', `/tmp/dlx-12345/node_modules/${PACKAGE}`],
    ['yarn dlx', `/tmp/xfs-1a2b3c/dlx-12345/node_modules/${PACKAGE}`],
    ['bunx', `/private/var/folders/x/T/bunx-501-@ruleo/cli@latest/node_modules/${PACKAGE}`],
  ])('%s：临时运行', (_, directory) => {
    expect(globalInstall(directory)).toEqual({ install: 'temporary' })
  })
})

describe('更新命令', () => {
  const target = { name: PACKAGE, version: '1.3.0' }

  it.each([
    ['npm', `/usr/local/lib/node_modules/${PACKAGE}`, 'npm install --global @ruleo/cli@1.3.0'],
    [
      'yarn',
      `/Users/a/.config/yarn/global/node_modules/${PACKAGE}`,
      'yarn global add @ruleo/cli@1.3.0',
    ],
    [
      'bun',
      `/Users/a/.bun/install/global/node_modules/${PACKAGE}`,
      'bun add --global @ruleo/cli@1.3.0',
    ],
    [
      'volta',
      `/Users/a/.volta/tools/image/packages/${PACKAGE}/lib/node_modules/${PACKAGE}`,
      'volta install @ruleo/cli@1.3.0',
    ],
    [
      'Homebrew：formula 的名字从路径里取，不是包名',
      `/opt/homebrew/Cellar/ruleo/1.2.0/libexec/lib/node_modules/${PACKAGE}`,
      'brew upgrade ruleo',
    ],
  ])('%s', (_, directory, command) => {
    expect(globalUpdateCommand(directory, target)).toBe(command)
  })

  it.each([
    [
      'pnpm 装的：self-update 替使用者运行',
      `/Users/a/Library/pnpm/global/5/.pnpm/x/node_modules/${PACKAGE}`,
    ],
    ['认不出来：不猜', `/opt/tools/ruleo/node_modules/${PACKAGE}`],
    ['临时运行', `/Users/a/.npm/_npx/0123abcd/node_modules/${PACKAGE}`],
  ])('%s：没有要使用者运行的命令', (_, directory) => {
    expect(globalUpdateCommand(directory, target)).toBeUndefined()
  })
})

describe('查最新版本', () => {
  const commandLines = (directory: string): string[] =>
    latestQueries(directory, PACKAGE).map(({ command, parameters }) =>
      [command, ...parameters].join(' '),
    )

  it('默认问 registry：先 pnpm，没装 pnpm 时 npm', () => {
    expect(commandLines(`/usr/local/lib/node_modules/${PACKAGE}`)).toEqual([
      'pnpm view @ruleo/cli dist-tags.latest',
      'npm view @ruleo/cli dist-tags.latest',
    ])
  })

  it('Homebrew：问 formula 的版本，tap 没跟上时不提示装不上的版本', () => {
    const [query] = latestQueries(
      `/opt/homebrew/Cellar/ruleo/1.2.0/libexec/lib/node_modules/${PACKAGE}`,
      PACKAGE,
    )
    expect(query && [query.command, ...query.parameters].join(' ')).toBe(
      'brew info --json=v2 ruleo',
    )
    const stdout = JSON.stringify({ formulae: [{ versions: { stable: '1.3.0' } }] })
    expect(query?.read(stdout)).toBe('1.3.0')
  })
})
