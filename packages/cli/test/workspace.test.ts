/** workspace 服务：在临时目录里摆出真实的目录结构再读 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { CliError } from '../src/core/errors.ts'
import { project, failureOf } from './helpers.ts'
import { DEFAULT_SCRIPT_INFO } from '../src/core/services/script-info.ts'
import { createWorkspace, readPackagePatterns } from '../src/core/services/workspace.ts'

function manifest(name: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ name, ...extra })
}

describe('readPackagePatterns：读 pnpm-workspace.yaml 的 packages', () => {
  it.each([
    [
      '每行一个',
      'packages:\n  - \'packages/*\'\n  - "configs/*"\n  - docs\n',
      ['packages/*', 'configs/*', 'docs'],
    ],
    ['列表项不缩进', 'packages:\n- a\n- b\n', ['a', 'b']],
    [
      '有注释和空行',
      "# 说明\npackages:\n  # 应用\n  - 'apps/*' # 行尾\n\n  - libs/* # 行尾\nengineStrict: true\n",
      ['apps/*', 'libs/*'],
    ],
    ['排除项', "packages:\n  - 'packages/**'\n  - '!**/test/**'\n", ['packages/**', '!**/test/**']],
    ['后面还有别的字段', 'packages:\n  - a\ncatalog:\n  - not-a-package\n', ['a']],
    ['写在一行里', 'packages: [\'a/*\', "b", c]\n', ['a/*', 'b', 'c']],
    ['空数组', 'packages: []\n', []],
    ['键带引号', '"packages":\n  - a\n', ['a']],
    ['单引号里的引号', "packages:\n  - 'it''s'\n", ["it's"]],
    ['没有这个字段', 'engineStrict: true\n', []],
    ['缩进的同名字段不算', 'settings:\n  packages:\n    - a\n', []],
    ['Windows 换行', 'packages:\r\n  - a\r\n  - b\r\n', ['a', 'b']],
    ['开头有 BOM（Windows 上有的编辑器会加）', '\u{FEFF}packages:\n  - a\n', ['a']],
    ['整份写在花括号里，但没有这个字段', '{ engineStrict: true }\n', []],
  ])('%s', (_, source, expected) => {
    expect(readPackagePatterns(source)).toEqual(expected)
  })

  it.each([
    ['整份写在花括号里', "# 说明\n---\n{ packages: ['a'] }\n"],
    ['多行的方括号写法', 'packages: [\n  a,\n  b\n]\n'],
    ['花括号', "packages: ['{a,b}/*']\n"],
    ['锚点和别名', 'packages:\n  - &first a\n  - *first\n'],
    ['不带引号的排除项（YAML 里 ! 是标签）', 'packages:\n  - !a\n'],
    ['双引号里有转义', 'packages:\n  - "a\\tb"\n'],
    ['多行字符串', 'packages:\n  - |\n    a\n'],
    ['列表项是对象', 'packages:\n  - path: a\n'],
  ])('认不出时返回 undefined：%s', (_, source) => {
    expect(readPackagePatterns(source)).toBeUndefined()
  })
})

describe('packages', () => {
  it('按 pnpm 的规则找包：有 package.json 的目录才算，不进 node_modules，排除项生效', async () => {
    const root = project({
      'package.json': manifest('root', { scripts: { build: 'tsc', bad: 1 } }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/**'\n  - 'docs'\n  - '!**/fixtures/**'\n",
      'packages/b/package.json': manifest('@x/b'),
      'packages/a/package.json': manifest('@x/a', {
        dependencies: { '@x/b': 'workspace:*', lodash: '^4.0.0' },
        devDependencies: { alias: 'workspace:@x/c@*', '@x/outside': 'workspace:*' },
      }),
      'packages/nested/c/package.json': manifest('@x/c'),
      'packages/a/node_modules/dep/package.json': manifest('dep'),
      'packages/a/fixtures/project/package.json': manifest('fixture'),
      'packages/not-a-package/readme.md': '',
      'docs/package.json': JSON.stringify({ private: true }),
    })
    const packages = await createWorkspace(root).packages()
    expect(packages.map((item) => [item.dir, item.name, item.dependencies])).toEqual([
      ['.', 'root', []],
      // 没写 name 的用目录名
      ['docs', 'docs', []],
      // 只算 workspace: 依赖的本地包；别名取真正的包名
      ['packages/a', '@x/a', ['@x/b', '@x/c']],
      ['packages/b', '@x/b', []],
      ['packages/nested/c', '@x/c', []],
    ])
    expect(packages[0]).toMatchObject({ path: root, scripts: { build: 'tsc' } })
    expect(packages[2]?.path).toBe(path.join(root, 'packages/a'))
  })

  it('排除项和 pnpm 一样：只排除模式匹配到的那个包，嵌套在它里面的包还在', async () => {
    const directories = async (...patterns: string[]): Promise<string[]> => {
      const root = project({
        'package.json': manifest('root'),
        'pnpm-workspace.yaml': `packages:\n${patterns.map((pattern) => `  - '${pattern}'\n`).join('')}`,
        'packages/a/package.json': manifest('a'),
        'packages/a/sub/package.json': manifest('sub'),
        'packages/b/package.json': manifest('b'),
      })
      const packages = await createWorkspace(root).packages()
      return packages.map((item) => item.dir)
    }
    // 期望值是 pnpm ls -r 对这几种写法的真实结果
    expect(await directories('packages/**', '!packages/a')).toEqual([
      '.',
      'packages/a/sub',
      'packages/b',
    ])
    expect(await directories('packages/**', '!./packages/*/')).toEqual(['.', 'packages/a/sub'])
    expect(await directories('packages/**', '!**/a')).toEqual(['.', 'packages/a/sub', 'packages/b'])
    expect(await directories('packages/**', '!packages/a/**')).toEqual(['.', 'packages/b'])
  })

  it('不是 monorepo 时只有根目录', async () => {
    const directories = async (root: string): Promise<string[]> => {
      const packages = await createWorkspace(root).packages()
      return packages.map((item) => item.dir)
    }
    const single = project({ 'package.json': manifest('single') })
    expect(await directories(single)).toEqual(['.'])

    // pnpm 10 把设置也放在 pnpm-workspace.yaml 里：没有 packages 字段不算 monorepo
    const settings = project({
      'package.json': manifest('single'),
      'pnpm-workspace.yaml': 'engineStrict: true\n',
    })
    expect(await directories(settings)).toEqual(['.'])
  })

  it('框架看 dependencies 和 peerDependencies，只在 devDependencies 里的不算，两个都有时不猜', async () => {
    const root = project({
      'package.json': manifest('root'),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/site/package.json': manifest('site', { dependencies: { vue: '^3.5.0' } }),
      'packages/ui/package.json': manifest('ui', {
        peerDependencies: { react: '>=18' },
        devDependencies: { react: '^19.0.0' },
      }),
      'packages/lint/package.json': manifest('lint', { devDependencies: { vue: '^3.5.0' } }),
      'packages/both/package.json': manifest('both', {
        dependencies: { vue: '^3.5.0', react: '^19.0.0' },
      }),
    })
    const packages = await createWorkspace(root).packages()
    expect(packages.map((item) => [item.name, item.framework])).toEqual([
      ['root', undefined],
      ['both', undefined],
      ['lint', undefined],
      ['site', 'vue'],
      ['ui', 'react'],
    ])
  })

  it('一次运行只读一次：之后的调用拿到同一份结果', async () => {
    const root = project({ 'package.json': manifest('single') })
    const workspace = createWorkspace(root)
    const [first, second] = await Promise.all([workspace.packages(), workspace.packages()])
    expect(second).toBe(first)
  })

  it('packages 的写法认不出时改用 pnpm 列出来，结果一样', async () => {
    const root = project({
      'package.json': manifest('root', { private: true }),
      'pnpm-workspace.yaml': "packages: [\n  'packages/*'\n]\n",
      'packages/a/package.json': manifest('@x/a', { version: '1.0.0' }),
    })
    const packages = await createWorkspace(root).packages()
    expect(packages.map((item) => [item.dir, item.name])).toEqual([
      ['.', 'root'],
      ['packages/a', '@x/a'],
    ])
  })

  it('package.json 写错时报出是哪个文件', async () => {
    const root = project({
      'package.json': manifest('root'),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/a/package.json': '{ "name": ',
    })
    const error = await failureOf(createWorkspace(root).packages())
    expect(error).toBeInstanceOf(CliError)
    expect(error).toMatchObject({ code: 'WORKSPACE_INVALID' })
    expect((error as CliError).message).toContain(path.join(root, 'packages/a/package.json'))
  })
})

describe('packageOf', () => {
  it('文件属于目录最深的那个包，其余归根目录，仓库外的没有', async () => {
    const root = project({
      'package.json': manifest('root'),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/**'\n",
      'packages/a/package.json': manifest('a'),
      'packages/a/inner/package.json': manifest('inner'),
      'packages/ab/package.json': manifest('ab'),
    })
    const workspace = createWorkspace(root)
    const owner = async (file: string): Promise<string | undefined> => {
      const found = await workspace.packageOf(file)
      return found?.name
    }
    expect(await owner('packages/a/src/x.ts')).toBe('a')
    expect(await owner('packages/a/inner/x.ts')).toBe('inner')
    // 目录名只是前缀相同的不算
    expect(await owner('packages/ab/x.ts')).toBe('ab')
    expect(await owner('packages/a')).toBe('a')
    expect(await owner(path.join(root, 'packages/a/x.ts'))).toBe('a')
    expect(await owner('tsconfig.json')).toBe('root')
    expect(await owner('../outside.ts')).toBeUndefined()
  })

  it('目录名只有一个字符的包：和根目录的 `.` 一样长，也比根目录深', async () => {
    const root = project({
      'package.json': manifest('root'),
      'pnpm-workspace.yaml': "packages:\n  - 'a'\n",
      'a/package.json': manifest('a'),
    })
    const owner = await createWorkspace(root).packageOf('a/src/x.ts')
    expect(owner?.name).toBe('a')
  })
})

describe('脚本说明（内置的和 ruleo.config.ts 的 scriptInfo）', () => {
  const files = {
    'package.json': manifest('root', { scripts: { dev: 'turbo run dev', verify: 'turbo run x' } }),
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'packages/web/package.json': manifest('@x/web', { scripts: { dev: 'vite', build: 'b' } }),
    'packages/api/package.json': manifest('@x/api', { scripts: { dev: 'node .', lint: 'l' } }),
  }

  it('通用的按脚本名对每个包生效，包里写的覆盖通用的；空字符串去掉通用的说明', async () => {
    const packages = await createWorkspace(project(files), {
      scriptInfo: {
        common: { dev: '启动开发', build: '构建', nope: '没有包有这个脚本' },
        packages: {
          '@x/web': { dev: '启动 web' },
          'packages/api': { dev: '' },
          '.': { verify: '全部检查' },
        },
      },
    }).packages()
    expect(packages.map((item) => [item.name, item.scriptInfo])).toEqual([
      ['root', { dev: '启动开发', verify: '全部检查' }],
      ['@x/api', { lint: DEFAULT_SCRIPT_INFO.lint }],
      ['@x/web', { dev: '启动 web', build: '构建' }],
    ])
  })

  it('脚本名恰好是对象自带的成员（constructor）时照常：没写说明就是没有', async () => {
    const root = project({
      'package.json': manifest('root', { scripts: { constructor: 'x', dev: 'y' } }),
    })
    const [item] = await createWorkspace(root, {
      scriptInfo: { common: { dev: '启动' } },
    }).packages()
    expect(item?.scriptInfo).toEqual({ dev: '启动' })
  })

  it('没有配置时用内置的说明，内置里没有的脚本不带说明', async () => {
    const root = project({
      'package.json': manifest('root', { scripts: { dev: 'vite', verify: 'x', mine: 'y' } }),
    })
    const [item] = await createWorkspace(root).packages()
    expect(item?.scriptInfo).toEqual({
      dev: DEFAULT_SCRIPT_INFO.dev,
      verify: DEFAULT_SCRIPT_INFO.verify,
    })
  })

  it('common 里写成空字符串时去掉内置的说明', async () => {
    const root = project({ 'package.json': manifest('root', { scripts: { dev: 'vite' } }) })
    const [item] = await createWorkspace(root, { scriptInfo: { common: { dev: '' } } }).packages()
    expect(item?.scriptInfo).toEqual({})
  })

  it.each([
    [
      '写了没有的包',
      { scriptInfo: { packages: { '@x/wbe': { dev: 'x' } } } },
      "把 ruleo.config.ts 的 scriptInfo.packages['@x/wbe'] 改成仓库里的包名、相对根目录的目录或 .：没有这个包。",
      { dev: DEFAULT_SCRIPT_INFO.dev, build: DEFAULT_SCRIPT_INFO.build },
    ],
    [
      '写了包里没有的脚本',
      { scriptInfo: { packages: { '@x/web': { lint: 'x', dev: '启动 web' } } } },
      "去掉 ruleo.config.ts 的 scriptInfo.packages['@x/web']['lint']，或改成 @x/web 里有的脚本：@x/web 的 package.json 里没有这个脚本。",
      { dev: '启动 web', build: DEFAULT_SCRIPT_INFO.build },
    ],
  ])(
    '%s时记成问题，packages() 照常给出、对得上的说明照常生效',
    async (_, settings, message, webInfo) => {
      const workspace = createWorkspace(project(files), settings)
      const packages = await workspace.packages()
      expect(packages.map((item) => item.name)).toEqual(['root', '@x/api', '@x/web'])
      expect(await workspace.scriptInfoProblems()).toEqual([message])
      expect(packages.find((item) => item.name === '@x/web')?.scriptInfo).toEqual(webInfo)
    },
  )

  it.each([String.raw`packages\web`, './packages/web/', 'packages/api/../web'])(
    '目录写成 %s 也认得出',
    async (key) => {
      const workspace = createWorkspace(project(files), {
        scriptInfo: { packages: { [key]: { dev: '启动 web' } } },
      })
      const packages = await workspace.packages()
      const web = packages.find((item) => item.name === '@x/web')
      expect(web?.scriptInfo).toMatchObject({ dev: '启动 web' })
      expect(await workspace.scriptInfoProblems()).toEqual([])
    },
  )

  it('没有问题时是空的', async () => {
    expect(await createWorkspace(project(files)).scriptInfoProblems()).toEqual([])
  })
})
