/**
 * info：在临时项目里真实运行。分层表来自项目的 .dependency-cruiser.ts 和装在项目里的 @ruleo/depcruise-config，
 * 用例里链接的是本仓库的那个包（见 helpers.ts）。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, expect, describe } from 'vitest'
import { styleText, stripVTControlCharacters } from 'node:util'

import type {
  LayerInfo,
  LayersInfo,
  ProjectInfo,
  PackageLayers,
} from '../../src/plugins/info/types.ts'

import { runCli } from '../../src/testing.ts'
import { API, project, PACKAGE_ROOT } from '../helpers.ts'
import {
  EMPTY,
  displayWidth,
  depcruiseConfig,
  fakeSharedPackage,
  projectWithDepcruise,
} from './helpers.ts'

/** 期望的颜色码照实现的做法生成：不看运行用例的进程接没接着终端 */
const RAW = { validateStream: false }

interface JsonItem<Data> {
  name: string
  plugin: string
  status: string
  data?: Data
  error?: { code: string; kind: string; message: string }
}

async function infoJson(cwd: string, ...parameters: string[]) {
  const { exitCode, stdout } = await runCli(['info', '--json', ...parameters], { cwd })
  const { items } = JSON.parse(stdout) as { items: JsonItem<unknown>[] }
  const find = (name: string) => items.find((item) => item.name === name)
  return {
    exitCode,
    items,
    project: find('info project') as JsonItem<ProjectInfo> | undefined,
    layers: find('info layers') as JsonItem<LayersInfo> | undefined,
  }
}

/** 一层压成一行，方便整张表一起比：[层, 目录（建了的带 +）, 可以引用] */
function summarize(layers: LayerInfo[]): [string, string, string][] {
  return layers.map((layer) => [
    layer.name,
    layer.directories
      .map((directory) => `${directory.exists ? '+' : '-'}${directory.path}`)
      .join(' '),
    layer.canImport.join(' '),
  ])
}

/** 最宽的一行占几格 */
function widest(text: string): number {
  return Math.max(...text.split('\n').map((line) => displayWidth(line)))
}

/** 去掉空白：长句子折在哪里随分词，比的是内容有没有丢 */
function squash(text: string): string {
  return text.replaceAll(/\s+/gu, '')
}

function onlyPackage(layers: JsonItem<LayersInfo> | undefined): PackageLayers {
  const packages = layers?.data?.packages ?? []
  if (packages.length !== 1) throw new Error(`期望一个包，实际 ${String(packages.length)} 个`)
  return packages[0]!
}

describe('单包项目', () => {
  const files = {
    'package.json': JSON.stringify({
      name: 'my-app',
      packageManager: 'pnpm@10.18.1',
      engines: { node: '>=24' },
      scripts: { dev: 'vite', typecheck: 'vue-tsc', depcheck: 'depcruise src' },
      dependencies: { vue: '^3.5.0' },
    }),
    '.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'vue' }`),
    'src/main.ts': EMPTY,
    'src/router/index.ts': EMPTY,
    'src/pages/index.vue': '<template><main /></template>\n',
    'src/api/http.ts': EMPTY,
  }

  it('文字输出：每块标明来源、块之间空一行，分层拆成「分层」「可以引用」「其他约定」三块', async () => {
    const { exitCode, stdout, stderr } = await runCli(['info'], {
      cwd: projectWithDepcruise(files),
    })
    expect(stderr).toBe('')
    expect(exitCode).toBe(0)
    const title = '  其他约定\n'
    const at = stdout.indexOf(title)
    expect(stdout.slice(0, at + title.length)).toBe(
      [
        '✓ info project（info）',
        '',
        '  单包项目 · pnpm@10.18.1 · Node >=24',
        '',
        '  包',
        '    .  my-app  vue',
        '',
        '  脚本',
        '    .  dev typecheck depcheck',
        '',
        '✓ info layers（info）',
        '',
        '  根目录 · my-app',
        '  vue 预设 · 源码目录 src · 配置 .dependency-cruiser.ts',
        '',
        '  分层',
        '    router       src/router/                               路由表',
        '    views        src/pages/                                页面，组合组件和逻辑',
        '    components   src/components/（还没建）                 可复用的组件，数据通过 props 传入',
        '    composables  src/composables/ 或 src/hooks/（还没建）  组合式函数，业务逻辑',
        '    stores       src/stores/（还没建）                     Pinia store',
        '    api          src/api/                                  请求函数，需要时处理后端数据',
        '    types        src/types/（还没建）                      各层共用的类型，包括接口数据',
        '    utils        src/utils/（还没建）                      纯函数',
        '',
        '  可以引用',
        '    router       → views components composables stores api types utils',
        '    views        → components composables stores api types utils',
        '    components   → composables stores types utils',
        '    composables  → stores api types utils',
        '    stores       → api types utils',
        '    api          → types utils',
        '    types        → 不能引用其他层',
        '    utils        → types',
        '',
        '  其他约定',
        '',
      ].join('\n'),
    )
    // 其他约定：路径一行，说明缩进写在下面
    const conventions = stdout.slice(at + title.length)
    expect(conventions).toContain(
      '    *.test.*  *.spec.*  __tests__/  src/testing/\n      测试文件：不受分层规则约束，业务代码不能引用它们\n',
    )
    expect(conventions).toContain('    src/api/  src/utils/http\n      请求库（axios、ky 等）')
    // 长的说明折成几行，内容不丢
    expect(conventions).toContain('    src/mocks/\n      接口 mock（MSW），不属于任何一层：')
    expect(squash(conventions)).toContain(
      squash(
        '接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils',
      ),
    )
    expect(stdout.endsWith('\n')).toBe(true)
    expect(stdout.endsWith('\n\n')).toBe(false)
  })

  it('--json：每条子命令有名字、来源，data 是声明过类型的结构', async () => {
    const {
      exitCode,
      items,
      project: projectItem,
      layers,
    } = await infoJson(projectWithDepcruise(files))
    expect(exitCode).toBe(0)
    expect(items.map((item) => [item.name, item.plugin, item.status])).toEqual([
      ['info project', 'info', 'ok'],
      ['info layers', 'info', 'ok'],
    ])
    expect(projectItem?.data).toEqual({
      monorepo: false,
      turbo: false,
      packageManager: 'pnpm@10.18.1',
      node: '>=24',
      packages: [
        { name: 'my-app', dir: '.', framework: 'vue', scripts: ['dev', 'typecheck', 'depcheck'] },
      ],
    } satisfies ProjectInfo)

    const { layers: table, conventions, ...rest } = onlyPackage(layers)
    expect(rest).toEqual({
      name: 'my-app',
      dir: '.',
      config: '.dependency-cruiser.ts',
      framework: 'vue',
      sourceDirectory: 'src',
    })
    expect(summarize(table)).toEqual([
      ['router', '+src/router', 'views components composables stores api types utils'],
      ['views', '-src/views +src/pages', 'components composables stores api types utils'],
      ['components', '-src/components', 'composables stores types utils'],
      ['composables', '-src/composables -src/hooks', 'stores api types utils'],
      ['stores', '-src/stores', 'api types utils'],
      ['api', '+src/api', 'types utils'],
      ['types', '-src/types', ''],
      ['utils', '-src/utils', 'types'],
    ])
    expect(table[0]).toEqual({
      name: 'router',
      directories: [{ path: 'src/router', exists: true }],
      description: '路由表',
      canImport: ['views', 'components', 'composables', 'stores', 'api', 'types', 'utils'],
    } satisfies LayerInfo)
    expect(conventions[1]).toEqual({
      paths: ['src/mocks/'],
      description: expect.stringContaining('接口 mock（MSW）') as string,
      rules: ['not-to-mocks', 'msw-only-in-mocks', 'mocks-only-to-api-types-utils'],
    })
  })

  it('写了名字只看那一块', async () => {
    const { exitCode, stdout } = await runCli(['info', 'project'], {
      cwd: projectWithDepcruise(files),
    })
    expect(exitCode).toBe(0)
    expect(stdout.split('\n', 1)[0]).toBe('✓ info project（info）')
    expect(stdout).not.toContain('info layers')
  })

  it('接着终端才上色；去掉颜色码以后，和不上色时一个字不差', async () => {
    const cwd = projectWithDepcruise(files)
    const plain = await runCli(['info'], { cwd })
    const colored = await runCli(['info'], { cwd, stdoutIsTTY: true })
    expect(plain.stdout).toBe(stripVTControlCharacters(plain.stdout))
    expect(colored.stdout).not.toBe(plain.stdout)
    expect(stripVTControlCharacters(colored.stdout)).toBe(plain.stdout)

    // 小标题加粗，第一列（包的目录、层名）青色，认出来的框架绿色，还没建的目录黄色，说明变暗
    expect(colored.stdout).toContain(`  ${styleText('bold', '分层', RAW)}\n`)
    expect(colored.stdout).toContain(`    ${styleText('cyan', 'router', RAW)}`)
    expect(colored.stdout).toContain(`my-app  ${styleText('green', 'vue', RAW)}\n`)
    expect(colored.stdout).toContain(`src/components/${styleText('yellow', '（还没建）', RAW)}`)
    expect(colored.stdout).toContain(`${styleText('dim', '路由表', RAW)}\n`)
    expect(colored.stdout).toContain(
      `${styleText('cyan', 'types', RAW)}        ${styleText('dim', '→ 不能引用其他层', RAW)}\n`,
    )
  })

  it('--json 里的 text 是纯文本：接着终端也没有颜色码', async () => {
    const { stdout } = await runCli(['info', '--json'], {
      cwd: projectWithDepcruise(files),
      stdoutIsTTY: true,
    })
    expect(stdout).toBe(stripVTControlCharacters(stdout))
    expect(stdout).toContain('→ 不能引用其他层')
  })

  it('每行不超过 100 列：脚本多、目录都没建的时候折行，续行和那一列对齐', async () => {
    const scripts = Object.fromEntries(
      Array.from({ length: 24 }, (_, index) => [`script:number-${String(index)}`, 'x']),
    )
    const root = projectWithDepcruise({
      'package.json': JSON.stringify({ name: 'wide', scripts, dependencies: { react: '^19.0.0' } }),
      '.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'react' }`),
    })
    const { stdout } = await runCli(['info'], { cwd: root })
    expect(widest(stdout)).toBeLessThanOrEqual(100)
    const lines = stdout.split('\n')

    // 脚本折成几行，续行从脚本那一列开始
    const first = lines.findIndex((line) => line.startsWith('    .  script:number-0 '))
    expect(first).toBeGreaterThan(-1)
    expect(lines[first + 1]).toMatch(/^ {7}script:number-\d+ /u)
    expect(stdout.match(/script:number-\d+/gu)).toHaveLength(24)

    // 目录都没建时「目录」那一列很宽，「放什么」放不下：折行，续行和「放什么」对齐
    const hooks = lines.findIndex((line) => /^ {4}hooks\s+src\/hooks\/（还没建）/u.test(line))
    const column = displayWidth(lines[hooks]!.slice(0, lines[hooks]!.indexOf('自定义 hook')))
    expect(lines[hooks + 1]).toMatch(new RegExp(String.raw`^ {${String(column)}}\S`, 'u'))
    expect(squash(`${lines[hooks]!}${lines[hooks + 1]!}`)).toContain(
      squash('自定义 hook，业务逻辑；服务端数据用 TanStack Query 封装'),
    )
  })

  it('按生效的配置给：改了源码目录、关掉的分层规则、整条替换的规则都反映出来', async () => {
    const root = projectWithDepcruise({
      'package.json': JSON.stringify({ name: 'my-app', dependencies: { react: '^19.0.0' } }),
      '.dependency-cruiser.ts': depcruiseConfig(`{
  framework: 'react',
  sourceDirectory: 'app',
  httpPackage: 'packages/http',
  rules: { 'components-not-to-api': 'off', 'not-to-test': 'off' },
  forbidden: [{ name: 'pages-not-to-router', severity: 'error', from: {}, to: {} }],
}`),
      'app/services/user.ts': EMPTY,
      // 默认的源码目录下有同名目录也不算：看的是 app/
      'src/pages/Home.tsx': EMPTY,
    })
    const { layers } = await infoJson(root, 'layers')
    const described = onlyPackage(layers)
    expect(described).toMatchObject({ framework: 'react', sourceDirectory: 'app' })
    const byName = Object.fromEntries(described.layers.map((layer) => [layer.name, layer]))
    expect(byName.api?.directories).toEqual([
      { path: 'app/api', exists: false },
      { path: 'app/services', exists: true },
    ])
    expect(byName.pages?.directories).toEqual([{ path: 'app/pages', exists: false }])
    expect(byName.components?.canImport).toEqual(['hooks', 'api', 'stores', 'types', 'utils'])
    expect(byName.pages?.customized).toEqual(['pages-not-to-router'])
    const paths = described.conventions.map((convention) => convention.paths.join(' '))
    expect(paths).toContain('packages/http/')
    expect(paths).not.toContain('*.test.* *.spec.* __tests__/ app/testing/')

    const { stdout } = await runCli(['info', 'layers'], { cwd: root })
    expect(stdout).toContain(
      '  根目录 · my-app\n  react 预设 · 源码目录 app · 配置 .dependency-cruiser.ts\n',
    )
    expect(stdout).toMatch(/^ {4}api\s+app\/services\/\s+请求函数/mu)
    // 关掉了 components-not-to-api：components 可以引用 api 了
    expect(stdout).toContain('    components  → hooks api stores types utils\n')
    expect(stdout).toContain('\n    注意：pages-not-to-router 在配置里改过（')
    expect(squash(stdout)).toContain(
      squash(
        '注意：pages-not-to-router 在配置里改过（forbidden 里整条替换，或 rules 里加了 exclude 例外），对应的层实际能引用谁以配置为准。',
      ),
    )
    // 没有另加规则时不多说
    expect(described).not.toHaveProperty('extraRules')
    expect(stdout).not.toContain('另加了规则')
  })

  it('读不出含义的改动不猜，标出来：exclude 加的例外、forbidden 里另加的规则', async () => {
    const root = projectWithDepcruise({
      'package.json': JSON.stringify({ name: 'my-app' }),
      '.dependency-cruiser.ts': depcruiseConfig(`{
  framework: 'vue',
  rules: { 'components-not-to-api': { exclude: { from: ['^src/components/legacy/'] } } },
  forbidden: [
    { name: 'components-not-to-stores', severity: 'error', from: { path: '^src/components' }, to: { path: '^src/stores' } },
  ],
}`),
    })
    const { layers } = await infoJson(root, 'layers')
    const described = onlyPackage(layers)
    expect(described.extraRules).toEqual(['components-not-to-stores'])
    expect(described.layers.flatMap((layer) => layer.customized ?? [])).toEqual([
      'components-not-to-api',
    ])

    const { stdout } = await runCli(['info', 'layers'], { cwd: root })
    expect(stdout).toContain('\n    注意：components-not-to-api 在配置里改过（')
    expect(squash(stdout)).toContain(
      squash(
        '注意：配置的 forbidden 里另加了规则 components-not-to-stores，上面没有算进去，它们限制了什么以配置为准。',
      ),
    )
    expect(widest(stdout)).toBeLessThanOrEqual(100)
  })

  it('入口文件写的是包里实际有的那个；一个都没有时把几种写法都列出来', async () => {
    const config = { '.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'react' }`) }
    const manifest = { 'package.json': JSON.stringify({ name: 'my-app' }) }
    const entryOf = async (files: Record<string, string>): Promise<string[] | undefined> => {
      const { layers } = await infoJson(projectWithDepcruise({ ...manifest, ...config, ...files }))
      return onlyPackage(layers).conventions[0]?.paths
    }
    expect(await entryOf({ 'src/main.jsx': EMPTY })).toEqual(['src/main.jsx'])
    expect(await entryOf({ 'src/main.tsx': EMPTY })).toEqual(['src/main.tsx'])
    expect(await entryOf({})).toEqual(['src/main.{ts,tsx,js,jsx}'])
  })

  it('配置不叫默认的名字：按 depcruise 脚本里 --config 指的文件读', async () => {
    const root = projectWithDepcruise({
      'package.json': JSON.stringify({
        name: 'my-app',
        scripts: {
          dev: 'vite',
          depcheck: 'depcruise src --config ./config/depcruise.ts --output-type err-long',
        },
      }),
      'config/depcruise.ts': depcruiseConfig(`{ framework: 'vue' }`),
    })
    const { exitCode, layers } = await infoJson(root, 'layers')
    expect(exitCode).toBe(0)
    expect(onlyPackage(layers)).toMatchObject({ config: 'config/depcruise.ts', framework: 'vue' })

    // --config 指的文件不存在：和没配一样
    const missing = project({
      'package.json': JSON.stringify({
        name: 'my-app',
        scripts: { depcheck: 'depcruise src -c=config/none.ts' },
      }),
    })
    const unconfigured = await infoJson(missing, 'layers')
    expect(unconfigured.layers?.data?.skipped).toContain('没有包配了依赖检查')
  })

  it('每行不超过 100 列：packageManager 带完整性哈希、源码目录很深的时候', async () => {
    const hash = 'c'.repeat(128)
    const root = projectWithDepcruise({
      'package.json': JSON.stringify({
        name: 'my-app',
        packageManager: `pnpm@10.18.1+sha512.${hash}`,
        engines: { node: '^22.22.2 || ^24.15.0 || >=26' },
      }),
      '.dependency-cruiser.ts': depcruiseConfig(
        `{ framework: 'vue', sourceDirectory: 'packages/client/src' }`,
      ),
    })
    const { stdout } = await runCli(['info'], { cwd: root })
    expect(widest(stdout)).toBeLessThanOrEqual(100)
    // 给人看的那一行不带哈希，--json 里是原值
    expect(stdout).toContain('  单包项目 · pnpm@10.18.1 · Node ^22.22.2 || ^24.15.0 || >=26\n')
    const { project: projectItem } = await infoJson(root)
    expect(projectItem?.data?.packageManager).toBe(`pnpm@10.18.1+sha512.${hash}`)
    // 「目录」一列太宽，「放什么」换到下一行写，多缩进两格
    expect(stdout).toContain(
      '    composables  packages/client/src/composables/ 或 packages/client/src/hooks/（还没建）\n      组合式函数，业务逻辑\n',
    )
  })
})

describe('monorepo', () => {
  const files = {
    'package.json': JSON.stringify({ name: 'root', private: true, scripts: { verify: 'x' } }),
    'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    'turbo.json': '{ "tasks": {} }\n',
    'apps/admin/package.json': JSON.stringify({
      name: '@x/admin',
      scripts: { dev: 'vite' },
      dependencies: { react: '^19.0.0', '@x/ui': 'workspace:*' },
    }),
    'apps/admin/.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'react' }`),
    'apps/admin/src/hooks/useUser.ts': EMPTY,
    'apps/site/package.json': JSON.stringify({ name: '@x/site', dependencies: { vue: '^3.5.0' } }),
    'apps/site/.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'vue' }`),
    // 组件库：框架写在 peerDependencies 里
    'packages/ui/package.json': JSON.stringify({
      name: '@x/ui',
      peerDependencies: { react: '>=18' },
      devDependencies: { react: '^19.0.0' },
    }),
    // 只在 devDependencies 里有（测试样例、文档站用的）不算
    'packages/lint/package.json': JSON.stringify({
      name: '@x/lint',
      devDependencies: { vue: '^3.5.0' },
    }),
    // 两个都有：不猜
    'packages/bridge/package.json': JSON.stringify({
      name: '@x/bridge',
      dependencies: { vue: '^3.5.0', react: '^19.0.0' },
    }),
  }
  const create = () => projectWithDepcruise(files, ['apps/admin', 'apps/site'])

  it('info project：整个仓库一份，列出所有包和各自的框架', async () => {
    const { project: projectItem } = await infoJson(create())
    expect(projectItem?.data).toEqual({
      monorepo: true,
      turbo: true,
      packages: [
        { name: 'root', dir: '.', scripts: ['verify'] },
        { name: '@x/admin', dir: 'apps/admin', framework: 'react', scripts: ['dev'] },
        { name: '@x/site', dir: 'apps/site', framework: 'vue', scripts: [] },
        { name: '@x/bridge', dir: 'packages/bridge', scripts: [] },
        { name: '@x/lint', dir: 'packages/lint', scripts: [] },
        { name: '@x/ui', dir: 'packages/ui', framework: 'react', scripts: [] },
      ],
    } satisfies ProjectInfo)

    const { stdout } = await runCli(['info', 'project'], { cwd: create() })
    expect(stdout).toBe(
      [
        '✓ info project（info）',
        '',
        '  monorepo · 5 个子包 · Turborepo',
        '',
        '  包',
        '    .                root',
        '    apps/admin       @x/admin   react',
        '    apps/site        @x/site    vue',
        '    packages/bridge  @x/bridge',
        '    packages/lint    @x/lint',
        '    packages/ui      @x/ui      react',
        '',
        // 没有脚本的包不列
        '  脚本',
        '    .           verify',
        '    apps/admin  dev',
        '',
      ].join('\n'),
    )
    // 没认出框架的包那一格是空的：上色时也不留行尾的空格
    const colored = await runCli(['info', 'project'], { cwd: create(), stdoutIsTTY: true })
    expect(stripVTControlCharacters(colored.stdout)).toBe(stdout)
  })

  it('info layers：每个配了依赖检查的包一张表，目录建没建按各自的包目录看', async () => {
    const root = create()
    const { layers } = await infoJson(root)
    const packages = layers?.data?.packages ?? []
    expect(packages.map((item) => [item.name, item.dir, item.framework])).toEqual([
      ['@x/admin', 'apps/admin', 'react'],
      ['@x/site', 'apps/site', 'vue'],
    ])
    const hooks = packages[0]?.layers.find((layer) => layer.name === 'hooks')
    expect(hooks?.directories).toEqual([{ path: 'src/hooks', exists: true }])
    // 另一个包里没有这个目录
    const composables = packages[1]?.layers.find((layer) => layer.name === 'composables')
    expect(composables?.directories).toEqual([
      { path: 'src/composables', exists: false },
      { path: 'src/hooks', exists: false },
    ])

    const { stdout } = await runCli(['info', 'layers'], { cwd: root })
    // 每个包一块，块之间空一行
    expect(stdout).toContain(
      '✓ info layers（info）\n\n  apps/admin · @x/admin\n  react 预设 · 源码目录 src · 配置 .dependency-cruiser.ts\n',
    )
    expect(stdout).toContain(
      '\n\n  apps/site · @x/site\n  vue 预设 · 源码目录 src · 配置 .dependency-cruiser.ts\n',
    )
  })

  it('在子包目录里运行，给的还是整个仓库', async () => {
    const root = create()
    const { project: projectItem, layers } = await infoJson(`${root}/apps/site`)
    expect(projectItem?.data?.packages).toHaveLength(6)
    expect(layers?.data?.packages).toHaveLength(2)
  })
})

describe('没有配依赖检查', () => {
  it('info layers 跳过并写明原因，不算出错', async () => {
    const root = project({ 'package.json': JSON.stringify({ name: 'plain' }) })
    const { exitCode, stdout } = await runCli(['info'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stdout).toBe(
      [
        '✓ info project（info）',
        '',
        '  单包项目',
        '',
        '  包',
        '    .  plain',
        '',
        '✓ info layers（info）',
        '  跳过：没有包配了依赖检查（包目录下没有 .dependency-cruiser.*）',
        '',
      ].join('\n'),
    )
    const { layers } = await infoJson(root)
    expect(layers?.data).toEqual({
      skipped: '没有包配了依赖检查（包目录下没有 .dependency-cruiser.*）',
      packages: [],
    } satisfies LayersInfo)
  })
})

describe('配置不是 @ruleo/depcruise-config 生成的：不算错，单独列出来，读得出的包照常给', () => {
  const REASON =
    '这份配置不是用 @ruleo/depcruise-config 的 defineConfig(...) 生成的（手写的、JSON、展开后重新拼的都读不出来），分层以这个文件为准'
  const manifest = { 'package.json': JSON.stringify({ name: 'plain' }) }
  const cases: [title: string, create: () => string, config: string][] = [
    [
      '手写的配置，项目里没装 @ruleo/depcruise-config',
      () =>
        project({ ...manifest, '.dependency-cruiser.mjs': `export default { forbidden: [] }\n` }),
      '.dependency-cruiser.mjs',
    ],
    [
      '把 defineConfig 的返回值展开后重新拼的对象',
      () =>
        projectWithDepcruise({
          ...manifest,
          '.dependency-cruiser.ts': `import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default { ...defineConfig({ framework: 'vue' }) }\n`,
        }),
      '.dependency-cruiser.ts',
    ],
    [
      'JSON 配置',
      () => project({ ...manifest, '.dependency-cruiser.json': '{ "forbidden": [] }\n' }),
      '.dependency-cruiser.json',
    ],
  ]

  it.each(cases)('%s', async (_title, create, config) => {
    const root = create()
    const { exitCode, layers } = await infoJson(root)
    expect(exitCode).toBe(0)
    expect(layers?.status).toBe('ok')
    expect(layers?.data).toEqual({
      packages: [],
      unreadable: [{ name: 'plain', dir: '.', config, reason: REASON }],
    } satisfies LayersInfo)

    const { stdout } = await runCli(['info', 'layers'], { cwd: root })
    expect(stdout).toContain(
      `✓ info layers（info）\n\n  根目录 · plain\n  读不出分层（${config}）：`,
    )
    expect(squash(stdout)).toContain(squash(REASON))
    expect(widest(stdout)).toBeLessThanOrEqual(100)
  })

  it('monorepo 里一个包是手写的配置：其他包的分层表照常输出', async () => {
    const root = projectWithDepcruise(
      {
        'package.json': JSON.stringify({ name: 'root' }),
        'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
        'apps/web/package.json': JSON.stringify({ name: 'web' }),
        'apps/web/.dependency-cruiser.ts': depcruiseConfig(`{ framework: 'vue' }`),
        'packages/server/package.json': JSON.stringify({ name: 'server' }),
        'packages/server/.dependency-cruiser.cjs': `module.exports = { forbidden: [] }\n`,
      },
      ['apps/web'],
    )
    const { exitCode, layers } = await infoJson(root)
    expect(exitCode).toBe(0)
    expect(layers?.data?.packages.map((item) => item.dir)).toEqual(['apps/web'])
    expect(layers?.data?.unreadable).toEqual([
      { name: 'server', dir: 'packages/server', config: '.dependency-cruiser.cjs', reason: REASON },
    ])

    const { stdout } = await runCli(['info', 'layers'], { cwd: root })
    expect(stdout).toContain('\n  apps/web · web\n  vue 预设 · 源码目录 src')
    expect(stdout).toContain(
      '\n\n  packages/server · server\n  读不出分层（.dependency-cruiser.cjs）：',
    )
  })
})

describe('依赖检查的配置加载不了：info layers 报错，第一行是改法，info project 照常', () => {
  const manifest = { 'package.json': JSON.stringify({ name: 'broken' }) }
  const cases: [title: string, create: () => string, code: string, firstLine: string][] = [
    [
      '配置加载时抛错',
      () =>
        projectWithDepcruise({
          ...manifest,
          '.dependency-cruiser.ts': `throw new Error('配置里抛的错')\n`,
        }),
      'INFO_DEPCRUISE_CONFIG_FAILED',
      '修正 .dependency-cruiser.ts 里的错误后重试：info 要加载它来读分层。',
    ],
    [
      '装的 @ruleo/depcruise-config 还没有 describeConfig',
      () =>
        project({
          ...manifest,
          '.dependency-cruiser.mjs': depcruiseConfig(`{ framework: 'vue' }`),
          ...fakeSharedPackage(`export function defineConfig() { return { forbidden: [] } }\n`),
        }),
      'INFO_DEPCRUISE_OUTDATED',
      '升级 @ruleo/depcruise-config：pnpm up @ruleo/depcruise-config。装的版本还没有导出 describeConfig，info 读不出分层。',
    ],
    [
      'describeConfig 返回的数据这个版本的 ruleo 认不出',
      () =>
        project({
          ...manifest,
          '.dependency-cruiser.mjs': depcruiseConfig(`{ framework: 'vue' }`),
          ...fakeSharedPackage(
            `export function defineConfig() { return { forbidden: [] } }\nexport function describeConfig() { return { framework: 'vue', layers: 'v2' } }\n`,
          ),
        }),
      'INFO_DEPCRUISE_MISMATCH',
      '把 @ruleo/cli 和 @ruleo/depcruise-config 升到互相匹配的版本：.dependency-cruiser.mjs 的 describeConfig 返回的数据，这个版本的 ruleo 认不出来。',
    ],
    [
      // 配置本身没引用共享包，所以配置加载得了；CLI 去加载共享包时才发现它坏了
      '装的 @ruleo/depcruise-config 加载不了（安装被中断、缺了依赖）',
      () =>
        project({
          ...manifest,
          '.dependency-cruiser.mjs': `export default { forbidden: [] }\n`,
          ...fakeSharedPackage(`import 'a-dependency-that-is-not-installed'\n`),
        }),
      'INFO_DEPCRUISE_BROKEN',
      '重新安装依赖：pnpm install。项目里装的 @ruleo/depcruise-config 加载不了，info 读不出分层。',
    ],
  ]

  it.each(cases)('%s', async (_title, create, code, firstLine) => {
    const root = create()
    const { exitCode, project: projectItem, layers } = await infoJson(root)
    expect(exitCode).toBe(2)
    expect(projectItem?.status).toBe('ok')
    expect(layers).toMatchObject({ status: 'error', error: { code, kind: 'usage' } })
    expect(layers?.error?.message.split('\n', 1)[0]).toBe(firstLine)

    const { stdout } = await runCli(['info'], { cwd: root })
    expect(stdout).toContain(`! info layers（info）出错了\n  ${firstLine}`)
  })

  it('加载失败时带上原因；monorepo 里报错写的是相对仓库根目录的路径', async () => {
    const root = projectWithDepcruise(
      {
        'package.json': JSON.stringify({ name: 'root' }),
        'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n",
        'apps/web/package.json': JSON.stringify({ name: 'web' }),
        'apps/web/.dependency-cruiser.ts': `throw new Error('配置里抛的错')\n`,
      },
      ['apps/web'],
    )
    const { layers } = await infoJson(root)
    expect(layers?.error?.message).toBe(
      '修正 apps/web/.dependency-cruiser.ts 里的错误后重试：info 要加载它来读分层。\n配置里抛的错',
    )
  })
})

describe('其他插件往 info 里加内容', () => {
  const plugin = (name: string): Record<string, string> => ({
    'package.json': JSON.stringify({ name: 'with-plugin', type: 'module' }),
    'ruleo.config.ts': `
import { definePlugin, defineConfig } from '${API}'

const team = definePlugin({
  name: 'team',
  apiVersion: 1,
  subcommands: {
    info: {
      '${name}': {
        description: '多语言：文案放在哪、有哪些语言',
        run: async () => ({
          run: async ({ workspace }) => {
            const packages = await workspace.packages()
            return {
              ok: true,
              data: { locales: ['zh', 'en'], directory: 'src/locales', packages: packages.length },
              text: '  文案在 src/locales/，语言：zh、en',
            }
          },
        }),
      },
    },
  },
})

export default defineConfig({ plugins: [team()] })
`,
  })

  it('排在内置的后面，文字和 --json 里都标明来自哪个插件', async () => {
    const root = project(plugin('i18n'))
    const { exitCode, stdout } = await runCli(['info'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stdout.trimEnd().split('\n').slice(-2)).toEqual([
      '✓ info i18n（team）',
      '  文案在 src/locales/，语言：zh、en',
    ])

    const { items } = await infoJson(root)
    expect(items.map((item) => [item.name, item.plugin])).toEqual([
      ['info project', 'info'],
      ['info layers', 'info'],
      ['info i18n', 'team'],
    ])
    expect(items[2]?.data).toEqual({ locales: ['zh', 'en'], directory: 'src/locales', packages: 1 })

    const help = await runCli(['info', '--help'], { cwd: root })
    expect(help.stdout).toMatch(/project\s+仓库形态，每个包的目录、框架和脚本$/mu)
    expect(help.stdout).toMatch(/i18n\s+多语言：文案放在哪、有哪些语言（team）/u)
  })

  it('只看插件加的那一块', async () => {
    const { items } = await infoJson(project(plugin('i18n')), 'i18n')
    expect(items.map((item) => item.name)).toEqual(['info i18n'])
  })

  it('和内置的子命令重名时报错，不按加载顺序决定谁生效', async () => {
    const { exitCode, stdout, stderr } = await runCli(['info'], { cwd: project(plugin('layers')) })
    expect(exitCode).toBe(2)
    expect(stdout).toBe('')
    expect(stderr.trim()).toBe(
      '给插件「team」的子命令 info layers 换个名字：ruleo 的内置子命令已经叫这个名字。',
    )
  })
})

it('本包不把 @ruleo/depcruise-config 放进 dependencies：分层表要来自项目自己装的那一份', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
  ) as Record<string, Record<string, string> | undefined>
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    expect(
      Object.keys(manifest[field] ?? {}),
      `把 @ruleo/depcruise-config 从 packages/cli/package.json 的 ${field} 挪回 devDependencies：info 从项目的配置文件旁边找它（src/plugins/info/depcruise.ts），自己带一份的话版本会和项目用的对不上`,
    ).not.toContain('@ruleo/depcruise-config')
  }
})
