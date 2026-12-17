/**
 * 全局安装的 ruleo 是哪个包管理器装的：按包目录的真实路径认，不问包管理器。
 * 每条命令都会走到这里，问一次要几百毫秒；各家的全局目录有固定的样子，看路径就够了。
 * 认错的代价只是给错一条命令（不替使用者运行），pnpm 例外：真要运行 `pnpm add --global` 前还会再问 pnpm。
 *
 * 每个包管理器怎么认、怎么查最新版本、怎么更新只写在 RULES 里。
 */

import type { GlobalManager } from '../../api/context.ts'

type GlobalInstall =
  { install: 'global'; manager: GlobalManager | undefined } | { install: 'temporary' }

type Groups = Partial<Record<string, string>>

/** 查最新版本要运行的命令；`read` 从它的输出里取出版本号 */
export interface LatestQuery {
  command: string
  parameters: string[]
  read: (stdout: string) => unknown
}

/** `brew info --json=v2` 的输出里用到的部分 */
interface BrewInfo {
  formulae?: { versions?: { stable?: unknown } }[]
}

interface Rule {
  /** 对着统一成 `/` 的路径比，Windows 也能认 */
  pattern: RegExp
  install: GlobalInstall
  /**
   * 使用者自己要运行的更新命令，`target` 是 `包名@版本`，`groups` 是 pattern 的命名分组。
   * pnpm 没有：由 self-update 替使用者运行
   */
  command?: (target: string, groups: Groups) => string | undefined
  /** 最新版本不看 registry 时怎么查；不写就问 registry（registryQueries） */
  latest?: (groups: Groups) => LatestQuery[]
}

/** 先认临时运行的，再认各家的全局目录，npm 最后：Volta、Homebrew 装的 Node 包里面也是 `lib/node_modules` */
const RULES: Rule[] = [
  // npx：~/.npm/_npx/<哈希>/node_modules；pnpm dlx：缓存目录下的 dlx/，旧版本是临时目录下的 dlx-<pid>（yarn dlx 也是）；bunx：临时目录下的 bunx-<uid>-<包名>
  {
    pattern: /\/_npx\/|\/pnpm\/dlx\/|\/dlx-\d+\/|\/bunx-[^/]+\//u,
    install: { install: 'temporary' },
  },
  // <前缀>/Cellar/<formula>/<版本>/libexec/lib/node_modules。formula 的名字不一定是包名；
  // brew 只能升到 formula 里写的版本，所以最新版本问 brew，不看 registry：tap 没跟上时不提示装不上的版本
  {
    pattern: /\/Cellar\/(?<formula>[^/]+)\//u,
    install: { install: 'global', manager: 'brew' },
    command: (_, { formula = '' }) => `brew upgrade ${formula}`,
    latest: ({ formula = '' }) => [
      {
        command: 'brew',
        parameters: ['info', '--json=v2', formula],
        read: (stdout) => (JSON.parse(stdout) as BrewInfo).formulae?.[0]?.versions?.stable,
      },
    ],
  },
  // ~/.volta/tools/image/packages/<包名>/lib/node_modules
  {
    pattern: /\/tools\/image\/packages\//u,
    install: { install: 'global', manager: 'volta' },
    command: (target) => `volta install ${target}`,
  },
  // ~/.bun/install/global/node_modules
  {
    pattern: /\/install\/global\/node_modules\//u,
    install: { install: 'global', manager: 'bun' },
    command: (target) => `bun add --global ${target}`,
  },
  // ~/.config/yarn/global/node_modules；Windows 是 %LOCALAPPDATA%\Yarn\Data\global\node_modules
  {
    pattern: /\/yarn\/(?:data\/)?global\/node_modules\//iu,
    install: { install: 'global', manager: 'yarn' },
    command: (target) => `yarn global add ${target}`,
  },
  // ~/Library/pnpm/global/5/.pnpm/<包名>@<版本>/node_modules（PNPM_HOME 下的 global）。
  // 不认 .pnpm：项目里用 pnpm 装的也有它。改过 global-dir 的认不出来，self-update 会再问 pnpm
  { pattern: /\/pnpm\/global\//iu, install: { install: 'global', manager: 'pnpm' } },
  // <前缀>/lib/node_modules（nvm、fnm 装的 Node 也是）；Windows 的前缀下没有 lib：
  // %APPDATA%\npm\node_modules、官方安装包的 nodejs\node_modules、nvm-windows 的 nvm\v<版本>\node_modules
  {
    pattern: /\/lib\/node_modules\/|\/(?:npm|nodejs|nvm\/v[\d.]+)\/node_modules\//iu,
    install: { install: 'global', manager: 'npm' },
    command: (target) => `npm install --global ${target}`,
  },
]

function findRule(directory: string): { rule: Rule; groups: Groups } | undefined {
  const posix = `${directory.replaceAll('\\', '/')}/`
  for (const rule of RULES) {
    const found = rule.pattern.exec(posix)
    if (found !== null) return { rule, groups: found.groups ?? {} }
  }
  return undefined
}

/** `directory` 是包目录的真实路径，已经确定不在当前项目里 */
export function globalInstall(directory: string): GlobalInstall {
  return findRule(directory)?.rule.install ?? { install: 'global', manager: undefined }
}

/**
 * 使用者要自己运行、用同一个包管理器更新到 `version` 的命令。
 * pnpm 装的（self-update 会替他运行）、认不出来的、临时运行的是 undefined
 */
export function globalUpdateCommand(
  directory: string,
  { name, version }: { name: string; version: string },
): string | undefined {
  const found = findRule(directory)
  return found?.rule.command?.(`${name}@${version}`, found.groups)
}

/** 查最新版本的命令，前一个没装时用后一个 */
export function latestQueries(directory: string, name: string): LatestQuery[] {
  const found = findRule(directory)
  return found?.rule.latest?.(found.groups) ?? registryQueries(name)
}

/**
 * 问 registry：不自己发请求，私有源、按 scope 配的源、token 和代理都在 .npmrc 里，包管理器读得到。
 * 先问 pnpm；没装 pnpm 时问 npm，装了 Node 就有
 */
function registryQueries(name: string): LatestQuery[] {
  return ['pnpm', 'npm'].map((command) => ({
    command,
    parameters: ['view', name, 'dist-tags.latest'],
    read: (stdout) => stdout.trim(),
  }))
}
