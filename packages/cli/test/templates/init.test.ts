/**
 * 端到端：`ruleo templates init` 建出的模板仓库，真的交给 `ruleo create` 创建项目、`ruleo generate` 生成代码。
 * 装依赖、类型检查和构建要联网，这里不跑：改了骨架的内容时手动跑一遍（步骤在骨架的 README 里）。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { it, vi, expect, describe, afterEach } from 'vitest'

import { runCli } from '../../src/testing.ts'
import { generateJson } from '../generate/helpers.ts'
import { git, read, write, dataOf, project, PACKAGE_ROOT } from '../helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

/** 运行并要求成功，失败时把 stderr 带进断言的说明 */
async function succeed(cwd: string, ...argv: string[]): Promise<string> {
  const { exitCode, stdout, stderr } = await runCli(argv, { cwd })
  expect(exitCode, stderr).toBe(0)
  return stdout
}

/** 建好的模板仓库所在的目录，仓库叫 my-templates */
async function initialized(): Promise<string> {
  const cwd = project({})
  await succeed(cwd, 'templates', 'init', 'my-templates')
  return cwd
}

/** 新建一个模板仓库，再用它创建一个项目，返回项目目录；模板仓库在旁边的 my-templates */
async function createdApp(framework: string): Promise<string> {
  const cwd = await initialized()
  await succeed(cwd, 'create', 'my-app', '-t', `${framework}-app`, '--source', './my-templates')
  return path.join(cwd, 'my-app')
}

async function expectError(cwd: string, argv: string[], code: string, message: string) {
  const { exitCode, stdout, stderr } = await runCli(['templates', 'init', ...argv], { cwd })
  expect({ exitCode, stdout }).toEqual({ exitCode: 2, stdout: '' })
  expect(stderr.split('\n', 1)[0]).toBe(message)
  const json = await runCli(['--json', 'templates', 'init', ...argv], { cwd })
  expect(JSON.parse(json.stdout)).toMatchObject({ error: { code: `TEMPLATES_${code}` } })
}

describe('ruleo templates init', () => {
  it('写出清单、层、模板、生成器和 README，git init，给出能照着运行的命令', async () => {
    const cwd = project({})
    const stdout = await succeed(cwd, 'templates', 'init', 'my-templates')
    expect(stdout).toBe(`✓ templates init（templates）

  已新建模板仓库 my-templates，35 个文件
  项目模板  vue-app、react-app
  生成器    page、component、hook

  怎么改、怎么加模板和生成器，写在它的 README.md 里。先试一下：
    pnpm ruleo generate list --source ./my-templates
    pnpm ruleo create my-app --template vue-app --source ./my-templates
`)

    const root = path.join(cwd, 'my-templates')
    expect(existsSync(path.join(root, '.git'))).toBe(true)
    expect(read(root, 'README.md')).toMatch(/^# my-templates\n/u)
    const untracked = git(root, 'ls-files', '--others').split('\n')
    expect(untracked).toEqual(
      expect.arrayContaining([
        'templates.json',
        'generators.json',
        'layers/base/.gitignore',
        'templates/vue-app/package.json',
        'templates/react-app/package.json',
      ]),
    )
  })

  it('--json 给出模板、生成器和写入的文件', async () => {
    const cwd = project({})
    const stdout = await succeed(cwd, '--json', 'templates', 'init', 'my-templates')
    expect(dataOf(stdout)).toEqual({
      directory: path.join(cwd, 'my-templates'),
      templates: ['vue-app', 'react-app'],
      generators: ['page', 'component', 'hook'],
      files: expect.arrayContaining(['README.md', 'generators.json', 'templates.json']) as string[],
      gitInitialized: true,
    })
  })

  it('可以建在当前的空目录里；试用的项目提示建在旁边', async () => {
    const cwd = project({})
    const stdout = await succeed(cwd, 'templates', 'init', '.')
    expect(stdout).toContain('create ../my-app --template vue-app --source .')
    expect(existsSync(path.join(cwd, 'templates.json'))).toBe(true)
  })

  it.each([
    ['../sibling', '--source ../sibling'],
    // 要加引号的路径，各种 shell 写法不一样，不给能直接复制的
    ['my templates', '--source <模板仓库的目录>'],
    ['模板', '--source <模板仓库的目录>'],
  ])('目录写成 %s 时提示里是 %s', async (directory, source) => {
    const root = project({ 'work/.keep': '' })
    const stdout = await succeed(path.join(root, 'work'), 'templates', 'init', directory)
    expect(stdout).toContain(`generate list ${source}\n`)
  })

  it('目标目录已经在 git 仓库里时不再 git init', async () => {
    const cwd = project({})
    git(cwd, 'init', '--quiet')
    const stdout = await succeed(cwd, 'templates', 'init', 'my-templates')
    expect(stdout).toContain('没有执行 git init')
    expect(existsSync(path.join(cwd, 'my-templates/.git'))).toBe(false)
  })

  it('在项目外、ruleo.config.ts 坏了的目录里也能用', async () => {
    const cwd = project({ 'ruleo.config.ts': 'export default {' })
    await succeed(cwd, 'templates', 'init', 'my-templates')
  })
})

describe('建出来的模板仓库', () => {
  it.each([
    { framework: 'vue', extension: '.vue', test: '.ts', hooks: 'composables' },
    { framework: 'react', extension: '.tsx', test: '.tsx', hooks: 'hooks' },
  ])(
    '$framework：能创建项目，再生成页面、组件和 hook',
    async ({ framework, extension, test, hooks }) => {
      const app = await createdApp(framework)
      expect(JSON.parse(read(app, 'package.json'))).toMatchObject({ name: 'my-app', private: true })
      expect(read(app, '.gitignore').split('\n')).toContain('node_modules')
      // 页面生成器写到哪里，模板的路由就从哪里收集：对不上时生成的页面打不开
      expect(read(app, 'src/router.ts')).toContain(`('./pages/**/index${extension}'`)

      const generate = (...argv: string[]) =>
        succeed(app, 'generate', 'new', ...argv, '--source', '../my-templates')
      await generate('page', 'users/[id]', '--set', 'title=用户详情')
      await generate('component', 'UserCard')
      await generate('hook', 'useCounter')
      expect(read(app, `src/pages/users/[id]/index${extension}`)).toContain('<h1>用户详情</h1>')
      expect(read(app, `src/components/UserCard/index${extension}`)).toContain('title')
      expect(read(app, `src/${hooks}/useCounter.ts`)).toContain('export function useCounter(')

      // 都带测试，放在旁边的 __tests__/，用模板预装的 Vitest 跑
      expect(JSON.parse(read(app, 'package.json'))).toMatchObject({
        scripts: { test: 'vitest run' },
      })
      for (const file of [
        `src/pages/__tests__/index.test${test}`,
        `src/pages/users/[id]/__tests__/index.test${test}`,
        `src/components/UserCard/__tests__/index.test${test}`,
        `src/${hooks}/__tests__/useCounter.test.ts`,
      ]) {
        expect(read(app, file), file).toContain('expect(')
      }
    },
  )

  it.each([
    ['page', 'Users', 'INVALID_NAME'],
    ['page', 'users/', 'INVALID_NAME'],
    ['component', 'userCard', 'INVALID_NAME'],
    // 组件不分组：components/ 下每个目录就是一个组件
    ['component', 'users/UserCard', 'INVALID_NAME'],
    ['hook', 'counter', 'INVALID_NAME'],
    // 长名字不符合时也马上报错，正则没有成倍增加的拆法
    ['page', `${'a'.repeat(200)}_`, 'INVALID_NAME'],
    ['component', `${'a-'.repeat(100)}_`, 'INVALID_NAME'],
    // 没写标题：不生成空标题的页面
    ['page', 'users', 'MISSING_OPTION'],
  ])('生成器 %s 不接受 %s：%s', async (generator, name, code) => {
    const cwd = await initialized()
    write(cwd, 'app/package.json', '{ "name": "app", "dependencies": { "vue": "^3.5.0" } }')
    const app = path.join(cwd, 'app')
    const result = await generateJson(app, 'new', generator, name, '--source', '../my-templates')
    expect(result).toMatchObject({ exitCode: 2, error: { code: `GENERATE_${code}` } })
  })

  it.each(['vue', 'react'])('%s 模板的依赖版本和 playground 里的一致', async (framework) => {
    const starter = versions(await createdApp(framework))
    // React 的 playground 没有路由，没有可以对照的
    delete starter['react-router']
    expect(
      versions(path.join(PACKAGE_ROOT, '../../playground', framework)),
      '升级了 playground 的依赖时，把 src/plugins/templates/starter/ 里的版本一起改掉',
    ).toMatchObject(starter)
  })
})

describe('报错', () => {
  it('目录不是空的：不往里面加文件', async () => {
    const cwd = project({ 'my-templates/package.json': '{}' })
    await expectError(
      cwd,
      ['my-templates'],
      'TARGET_UNAVAILABLE',
      'my-templates 不是空目录，换一个目录名或先清空它。',
    )
    expect(existsSync(path.join(cwd, 'my-templates/templates.json'))).toBe(false)
  })

  it.each(['', ' '])('目录写成空的（%j）', async (directory) => {
    const message = '给模板仓库的目录写上值：现在是空的。'
    await expectError(project({}), [directory], 'EMPTY_OPTION', message)
  })

  it('没装 git 时一个文件都不写', async () => {
    const cwd = project({})
    vi.stubEnv('PATH', project({}))
    await expectError(cwd, ['my-templates'], 'GIT_MISSING', '没有找到 git，先安装 git 再运行。')
    expect(existsSync(path.join(cwd, 'my-templates'))).toBe(false)
  })

  it('写不进去时说明是哪个目录', async () => {
    const cwd = project({ file: '' })
    await expectError(
      cwd,
      ['file/my-templates'],
      'WRITE_FAILED',
      '写入 file/my-templates 失败，检查这个目录的写权限后，清空它再运行。',
    )
  })

  it('--patch 不会真的建出仓库', async () => {
    const cwd = project({})
    await expectError(
      cwd,
      ['--patch', 'my-templates'],
      'PATCH_UNSUPPORTED',
      '去掉 --patch：新建模板仓库要新建整个目录和 git 仓库，不能只输出补丁。',
    )
    expect(existsSync(path.join(cwd, 'my-templates'))).toBe(false)
  })
})

/** 包目录里 package.json 的全部依赖 */
function versions(directory: string): Record<string, string> {
  const { dependencies, devDependencies } = JSON.parse(read(directory, 'package.json')) as Record<
    string,
    Record<string, string> | undefined
  >
  return { ...dependencies, ...devDependencies }
}
