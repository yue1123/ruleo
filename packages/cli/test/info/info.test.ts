/**
 * info：在临时项目里真实运行。分层表来自项目的 .dependency-cruiser.ts 和装在项目里的 @ruleo/depcruise-config，
 * 用例里链接的是本仓库的那个包（见 helpers.ts）。
 */

import { it, expect, describe } from 'vitest'

import type {
  LayerInfo,
  LayersInfo,
  ProjectInfo,
  PackageLayers,
} from '../../src/plugins/info/types.ts'

import { API, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'
import { EMPTY, depcruiseConfig, fakeSharedPackage, projectWithDepcruise } from './helpers.ts'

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
    project: find('info.project') as JsonItem<ProjectInfo> | undefined,
    layers: find('info.layers') as JsonItem<LayersInfo> | undefined,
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

  it('文字输出：项目类型一块，分层表和目录约定一块，每块标明来源', async () => {
    const { exitCode, stdout, stderr } = await runCli(['info'], {
      cwd: projectWithDepcruise(files),
    })
    expect(stderr).toBe('')
    expect(exitCode).toBe(0)
    expect(stdout).toBe(
      [
        '✓ info.project（info）',
        '  单包项目，pnpm@10.18.1，Node >=24',
        '  目录  包名    框架  脚本',
        '  .     my-app  vue   dev typecheck depcheck',
        '✓ info.layers（info）',
        '  根目录（my-app）：vue 预设，源码目录 src，配置 .dependency-cruiser.ts',
        '    层           目录                                      放什么                             可以引用',
        '    router       src/router/                               路由表                             views components composables stores api types utils',
        '    views        src/pages/                                页面，组合组件和逻辑               components composables stores api types utils',
        '    components   src/components/（还没建）                 可复用的组件，数据通过 props 传入  composables stores types utils',
        '    composables  src/composables/ 或 src/hooks/（还没建）  组合式函数，业务逻辑               stores api types utils',
        '    stores       src/stores/（还没建）                     Pinia store                        api types utils',
        '    api          src/api/                                  请求函数，DTO → 领域模型的转换     types utils',
        '    types        src/types/（还没建）                      领域模型的类型                     （不能引用其他层）',
        '    utils        src/utils/（还没建）                      纯函数                             types',
        '    其他约定：',
        '      src/main.ts',
        '        入口文件：从它出发引用不到的文件会被报成没用的代码；只有它能加载 mocks/，而且只能在 import.meta.env.DEV 的判断里动态 import',
        '      src/mocks/',
        '        接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils',
        '      *.test.*  *.spec.*  __tests__/  src/testing/',
        '        测试文件：不受分层规则约束，业务代码不能引用它们',
        '      src/views/**/*.vue  src/pages/**/*.vue',
        '        页面文件：页面目录下不在 components/ 里的 .vue 都是页面（约定式路由），只能出现在路由表里，不能被其他文件 import',
        '      src/views/<名字>/components/  src/pages/<名字>/components/',
        '        页面拆出来的组件放在页面旁边的 components/ 里，只给这一组页面用：页面目录按第一级名字分组，不同组之间不能互相引用',
        '      src/composables/  src/hooks/  src/stores/  src/api/  src/types/  src/utils/',
        '        只放 TS 逻辑：不放 .vue 文件，也不引用 .vue 组件',
        '      src/composables/  src/hooks/',
        '        @tanstack/vue-query 只在这里用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx',
        '      src/api/  src/utils/http',
        '        请求库（axios、ky 等）只能在这里用，其他地方调用 api 层封装好的请求函数',
        '',
      ].join('\n'),
    )
  })

  it('--json：每个单项有名字、来源，data 是声明过类型的结构', async () => {
    const {
      exitCode,
      items,
      project: projectItem,
      layers,
    } = await infoJson(projectWithDepcruise(files))
    expect(exitCode).toBe(0)
    expect(items.map((item) => [item.name, item.plugin, item.status])).toEqual([
      ['info.project', 'info', 'ok'],
      ['info.layers', 'info', 'ok'],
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
    expect(stdout.split('\n', 1)[0]).toBe('✓ info.project（info）')
    expect(stdout).not.toContain('info.layers')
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
      '根目录（my-app）：react 预设，源码目录 app，配置 .dependency-cruiser.ts',
    )
    expect(stdout).toMatch(/^ {4}api\s+app\/services\/\s+请求函数/mu)
    expect(stdout).toContain(
      '    注意：pages-not-to-router 被配置里 forbidden 的同名规则替换了，对应的层实际能引用谁以那几条规则为准。',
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

  it('info.project：整个仓库一份，列出所有包和各自的框架', async () => {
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
        '✓ info.project（info）',
        '  monorepo（5 个子包），Turborepo',
        '  目录             包名       框架   脚本',
        '  .                root       -      verify',
        '  apps/admin       @x/admin   react  dev',
        '  apps/site        @x/site    vue    -',
        '  packages/bridge  @x/bridge  -      -',
        '  packages/lint    @x/lint    -      -',
        '  packages/ui      @x/ui      react  -',
        '',
      ].join('\n'),
    )
  })

  it('info.layers：每个配了依赖检查的包一张表，目录建没建按各自的包目录看', async () => {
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
    expect(stdout).toContain('  apps/admin（@x/admin）：react 预设，源码目录 src')
    expect(stdout).toContain('  apps/site（@x/site）：vue 预设，源码目录 src')
  })

  it('在子包目录里运行，给的还是整个仓库', async () => {
    const root = create()
    const { project: projectItem, layers } = await infoJson(`${root}/apps/site`)
    expect(projectItem?.data?.packages).toHaveLength(6)
    expect(layers?.data?.packages).toHaveLength(2)
  })
})

describe('没有配依赖检查', () => {
  it('info.layers 跳过并写明原因，不算出错', async () => {
    const root = project({ 'package.json': JSON.stringify({ name: 'plain' }) })
    const { exitCode, stdout } = await runCli(['info'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stdout).toBe(
      [
        '✓ info.project（info）',
        '  单包项目',
        '  目录  包名   框架  脚本',
        '  .     plain  -     -',
        '✓ info.layers（info）',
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

describe('依赖检查的配置读不出来：info.layers 报错，第一行是改法，info.project 照常', () => {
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
      '手写的配置，项目里没装 @ruleo/depcruise-config',
      () =>
        project({ ...manifest, '.dependency-cruiser.mjs': `export default { forbidden: [] }\n` }),
      'INFO_DEPCRUISE_NOT_PRESET',
      '让 .dependency-cruiser.mjs 直接导出 @ruleo/depcruise-config 的 defineConfig(...) 的返回值：info 从它读分层，手写的配置、展开后重新拼的对象读不出来。',
    ],
    [
      '把 defineConfig 的返回值展开后重新拼的对象',
      () =>
        projectWithDepcruise({
          ...manifest,
          '.dependency-cruiser.ts': `import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default { ...defineConfig({ framework: 'vue' }) }\n`,
        }),
      'INFO_DEPCRUISE_NOT_PRESET',
      '让 .dependency-cruiser.ts 直接导出 @ruleo/depcruise-config 的 defineConfig(...) 的返回值：info 从它读分层，手写的配置、展开后重新拼的对象读不出来。',
    ],
    [
      'JSON 配置',
      () => project({ ...manifest, '.dependency-cruiser.json': '{ "forbidden": [] }\n' }),
      'INFO_DEPCRUISE_NOT_PRESET',
      '让 .dependency-cruiser.json 直接导出 @ruleo/depcruise-config 的 defineConfig(...) 的返回值：info 从它读分层，手写的配置、展开后重新拼的对象读不出来。',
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
  ]

  it.each(cases)('%s', async (_title, create, code, firstLine) => {
    const root = create()
    const { exitCode, project: projectItem, layers } = await infoJson(root)
    expect(exitCode).toBe(2)
    expect(projectItem?.status).toBe('ok')
    expect(layers).toMatchObject({ status: 'error', error: { code, kind: 'usage' } })
    expect(layers?.error?.message.split('\n', 1)[0]).toBe(firstLine)

    const { stdout } = await runCli(['info'], { cwd: root })
    expect(stdout).toContain(`! info.layers（info）出错了\n  ${firstLine}`)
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
  items: {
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
      '✓ info.i18n（team）',
      '  文案在 src/locales/，语言：zh、en',
    ])

    const { items } = await infoJson(root)
    expect(items.map((item) => [item.name, item.plugin])).toEqual([
      ['info.project', 'info'],
      ['info.layers', 'info'],
      ['info.i18n', 'team'],
    ])
    expect(items[2]?.data).toEqual({ locales: ['zh', 'en'], directory: 'src/locales', packages: 1 })

    const help = await runCli(['info', '--help'], { cwd: root })
    expect(help.stdout).toMatch(/project\s+仓库形态，每个包的目录、框架和脚本（info）/u)
    expect(help.stdout).toMatch(/i18n\s+多语言：文案放在哪、有哪些语言（team）/u)
  })

  it('只看插件加的那一块', async () => {
    const { items } = await infoJson(project(plugin('i18n')), 'i18n')
    expect(items.map((item) => item.name)).toEqual(['info.i18n'])
  })

  it('和内置单项重名时报错，不按加载顺序决定谁生效', async () => {
    const { exitCode, stdout, stderr } = await runCli(['info'], { cwd: project(plugin('layers')) })
    expect(exitCode).toBe(2)
    expect(stdout).toBe('')
    expect(stderr.trim()).toBe(
      '插件「team」和「info」都注册了单项 info.layers：给其中一个换个名字。',
    )
  })
})
