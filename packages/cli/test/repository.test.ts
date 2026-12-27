/**
 * 整个仓库要保持一致、又没有哪个工具会查的几件事：各包的 Node 范围和 TypeScript 版本、typecheck 脚本、
 * @ruleo/ts-config 各预设的 tsBuildInfoFile、要发布的包的发布信息。放在这个包里只因为它已经有读别的包的测试（agent-variables.test.ts）。
 *
 * 读到的文件都列在本包 turbo.json 的 test inputs 里：这里新读一个文件要加进去，否则缓存命中时不会重跑。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import { PACKAGE_ROOT } from './helpers.ts'

const ROOT = path.join(PACKAGE_ROOT, '../..')

interface Manifest {
  version?: string
  private?: boolean
  files?: string[]
  description?: string
  repository?: { url?: string; directory?: string }
  bugs?: { url?: string }
  publishConfig?: { access?: string }
  engines?: { node?: string }
  scripts?: Record<string, string>
  devDependencies?: Record<string, string>
}

interface WorkspacePackage {
  /** 相对仓库根目录，如 packages/cli */
  directory: string
  manifest: Manifest
}

function read(file: string): string {
  return readFileSync(path.join(ROOT, file), 'utf8')
}

function readManifest(directory: string): Manifest {
  return JSON.parse(read(path.join(directory, 'package.json'))) as Manifest
}

/** pnpm-workspace.yaml 的 packages，只认本仓库用到的两种写法：`目录/*` 和单个目录 */
function workspacePackages(): WorkspacePackage[] {
  const [, list = ''] = /^packages:\n((?: {2}- .+\n)+)/mu.exec(read('pnpm-workspace.yaml')) ?? []
  return Array.from(list.matchAll(/- '?([^'\n]+)'?/gu), ([, pattern = '']) => pattern)
    .flatMap((pattern) => {
      if (!pattern.endsWith('/*')) return [pattern]
      const parent = pattern.slice(0, -2)
      return readdirSync(path.join(ROOT, parent))
        .map((name) => `${parent}/${name}`)
        .filter((directory) => existsSync(path.join(ROOT, directory, 'package.json')))
    })
    .map((directory) => ({ directory, manifest: readManifest(directory) }))
}

const root = readManifest('.')
const packages = workspacePackages()

it('读到了 pnpm-workspace.yaml 里的包（读不到时下面的用例都是空的）', () => {
  const directories = packages.map(({ directory }) => directory)
  expect(directories).toContain('packages/cli')
  expect(directories).toContain('configs/ts-config')
  expect(directories).toContain('docs')
})

describe('engines.node：各包和根目录 package.json 写成一样的', () => {
  const expected = root.engines?.node
  /** 只在浏览器里用、或只有 CSS 的包：不写，免得限制使用方的 Node 版本 */
  const NOT_ON_NODE = new Set(['packages/frame', 'packages/tailwind-utilities'])
  /** 要发布的共享包必须写；应用和文档站不发布，可以不写 */
  const isShared = (directory: string): boolean => /^(?:configs|packages)\//u.test(directory)

  it('根目录写了 engines.node', () => {
    expect(expected, '根目录 package.json 要有 engines.node').toBeTypeOf('string')
  })

  it.each(packages)('$directory', ({ directory, manifest }) => {
    const range = manifest.engines?.node
    const file = `${directory}/package.json`
    const [wanted, fix] = NOT_ON_NODE.has(directory)
      ? [
          undefined,
          `删掉 ${file} 的 engines.node：这个包不在 Node 里运行，写了会限制使用方的 Node 版本`,
        ]
      : [
          range !== undefined || isShared(directory) ? expected : undefined,
          `把 ${file} 的 engines.node 写成和根目录 package.json 一样的 "${expected}"` +
            '（升级依赖后范围变了要每个包一起改；只在浏览器里用、或只有 CSS 的包不写，加进这里的 NOT_ON_NODE）',
        ]
    expect(range, fix).toBe(wanted)
  })

  /** 写着范围原文的文档，范围变了要一起改；模板仓库 base 层的 package.json 不在本仓库，要手动同步 */
  it.each([
    'docs/guide/getting-started.md',
    'docs/contributing/index.md',
    'docs/contributing/new-package.md',
  ])('%s 里写的范围也一样', (file) => {
    expect(
      read(file).includes(expected ?? ''),
      `${file} 里的 Node 范围和根目录 package.json 的 engines.node（"${expected}"）不一样了：改成一样的，连带解释范围的文字`,
    ).toBe(true)
  })
})

describe('发布信息：npm 页面上的说明和链接，漏了要等发布以后才看得到', () => {
  const REPOSITORY = 'https://github.com/yue1123/ruleo'
  const shared = packages.filter(
    ({ directory, manifest }) =>
      /^(?:configs|packages)\//u.test(directory) && manifest.private !== true,
  )

  it.each(shared)('$directory', ({ directory, manifest }) => {
    const file = `${directory}/package.json`
    expect(manifest.description, `给 ${file} 写 description：一句话说明这个包做什么`).toBeTypeOf(
      'string',
    )
    expect(
      manifest.publishConfig?.access,
      `在 ${file} 的 publishConfig 里写 "access": "public"：带 scope 的包默认按私有发布，会失败`,
    ).toBe('public')
    expect(
      manifest.repository,
      `${file} 的 repository 写成仓库地址加本包的目录：从 CI 发布时 npm 会核对它和实际的仓库是否一致`,
    ).toEqual({ type: 'git', url: `git+${REPOSITORY}.git`, directory })
    expect(
      manifest.files,
      `在 ${file} 的 files 里加上 "CHANGELOG.md"：npm 不会自动带上更新日志`,
    ).toContain('CHANGELOG.md')
    expect(manifest.bugs?.url, `${file} 的 bugs.url 写成 ${REPOSITORY}/issues`).toBe(
      `${REPOSITORY}/issues`,
    )
  })

  it.each(shared)('$directory 的 README 没有相对链接', ({ directory }) => {
    const file = `${directory}/README.md`
    expect(existsSync(path.join(ROOT, file)), `加一份 ${file}：npm 页面显示的就是它`).toBe(true)
    const relative = Array.from(
      read(file).matchAll(/\]\((?!https?:|#)([^)]+)\)/gu),
      ([, href]) => href,
    )
    expect(
      relative,
      `${file} 里的这些链接改成 ${REPOSITORY}/blob/main/… 的完整地址：npm 页面上没有仓库里的其他文件`,
    ).toEqual([])
  })
})

describe('版本：所有要发布的包一起升，1.0 之前不写 major', () => {
  const shared = packages.filter(
    ({ directory, manifest }) =>
      /^(?:configs|packages)\//u.test(directory) && manifest.private !== true,
  )

  it('版本号都一样', () => {
    const versions = [...new Set(shared.map(({ manifest }) => manifest.version))]
    expect(
      versions,
      '各包的 version 改成一样的：版本号由 pnpm changeset version 统一改，不要手动改（.changeset/config.json 的 fixed）',
    ).toHaveLength(1)
  })

  const changesets = readdirSync(path.join(ROOT, '.changeset')).filter(
    (file) => file.endsWith('.md') && file !== 'README.md',
  )

  // 准备发 1.0 时删掉这一条
  it('变更说明里没有 major', () => {
    const major = changesets.filter((file) =>
      /^---\n[\s\S]*?: major\n[\s\S]*?---/u.test(read(`.changeset/${file}`)),
    )
    expect(
      major,
      '把 .changeset/ 里这几个文件的 major 改成 minor：0.x 时写 major 会直接发成 1.0.0，不兼容的改动在 1.0 之前也是升 minor',
    ).toEqual([])
  })
})

describe('typescript：各包和根目录写成同一个版本', () => {
  const expected = root.devDependencies?.typescript
  const withTypescript = packages.filter(
    ({ manifest }) => manifest.devDependencies?.typescript !== undefined,
  )

  it.each(withTypescript)('$directory', ({ directory, manifest }) => {
    expect(
      manifest.devDependencies?.typescript,
      `把 ${directory}/package.json 里 typescript 的版本写成和根目录一样的 "${expected}"：` +
        '版本固定在 ~6.0（typescript-eslint 还不支持 TS 7），要升就所有包一起升',
    ).toBe(expected)
  })
})

describe('typecheck 脚本：有 tsconfig 的包都要提供', () => {
  const withTsconfig = packages.filter(({ directory }) =>
    readdirSync(path.join(ROOT, directory)).some((file) => /^tsconfig.*\.json$/u.test(file)),
  )

  it.each(withTsconfig)('$directory', ({ directory, manifest }) => {
    expect(
      manifest.scripts?.typecheck,
      `给 ${directory}/package.json 加上 typecheck 脚本（"tsc -p tsconfig.json"，Vue 用 vue-tsc）：` +
        'pnpm verify 和提交时的 hook 都按这个名字找，没有的包会被悄悄跳过',
    ).toBeTypeOf('string')
  })
})

describe('@ruleo/ts-config 的预设：tsBuildInfoFile 各用各的文件', () => {
  const DIRECTORY = 'configs/ts-config'
  const presets = readdirSync(path.join(ROOT, DIRECTORY))
    .filter((file) => file.endsWith('.json') && file !== 'package.json')
    .map((file) => {
      const preset = JSON.parse(read(`${DIRECTORY}/${file}`)) as {
        compilerOptions?: { tsBuildInfoFile?: string }
      }
      return { file, tsBuildInfoFile: preset.compilerOptions?.tsBuildInfoFile ?? '（没写）' }
    })

  const example = presets.find(({ file }) => file === 'base.json')?.tsBuildInfoFile

  it.each(presets)(
    '$file 自己写了，并且在使用方的 node_modules/.cache/tsc/ 下',
    ({ file, tsBuildInfoFile }) => {
      expect(
        tsBuildInfoFile,
        `在 ${DIRECTORY}/${file} 的 compilerOptions 里写自己的 tsBuildInfoFile：照 base.json 的写法（${example}），` +
          '文件名换成 tsconfig.<预设名>.tsbuildinfo。不写会沿用 base.json 的文件名；路径不以 configDir 变量开头时，所有包会写进共享包自己的目录',
      ).toMatch(/^\$\{configDir\}\/node_modules\/\.cache\/tsc\/[\w.-]+\.tsbuildinfo$/u)
    },
  )

  it('文件名互不相同', () => {
    const names = presets.map(({ tsBuildInfoFile }) => tsBuildInfoFile)
    const repeated = presets
      .filter(
        ({ tsBuildInfoFile }) =>
          names.indexOf(tsBuildInfoFile) !== names.lastIndexOf(tsBuildInfoFile),
      )
      .map(({ file, tsBuildInfoFile }) => `${file}: ${tsBuildInfoFile}`)
    expect(
      repeated,
      '这几个预设的 tsBuildInfoFile 重名了，各改成自己的文件名（tsconfig.<预设名>.tsbuildinfo）：' +
        '同一个包里继承了它们的两个 tsconfig 会写同一个文件、互相覆盖，每次都全量检查',
    ).toEqual([])
  })
})
