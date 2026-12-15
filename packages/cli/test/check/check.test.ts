/**
 * check 内置的子命令：在临时仓库里真实运行各包的脚本（经 turbo，或逐包 pnpm run）。
 * 脚本用 node -e 模拟工具：打印一行，按需要以 0 或 1 退出。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { rmSync, writeFileSync } from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { API, git, commitAll, workspace, packageJson } from '../helpers.ts'

const PASS = `node -e "console.log('通过')"`
function fail(message: string): string {
  return `node -e "console.error('${message}'); process.exit(1)"`
}

interface PackageRun {
  name: string
  dir: string
  ok: boolean
  output?: string
}

interface JsonItem {
  name: string
  plugin: string
  status: string
  error?: { code: string; message: string }
  data?: { script: string; runner?: string; skipped?: string; packages: PackageRun[] }
}

async function checkJson(cwd: string, ...parameters: string[]) {
  const { exitCode, stdout } = await runCli(['check', '--json', ...parameters], { cwd })
  const { items } = JSON.parse(stdout) as { items: JsonItem[] }
  const byName = Object.fromEntries(items.map((item) => [item.name.slice('check '.length), item]))
  /** 这条子命令跑了哪些包 */
  const ran = (name: string) => byName[name]?.data?.packages.map((item) => item.name)
  return { exitCode, items, byName, ran }
}

describe('没有 turbo 的 monorepo：逐包 pnpm run', () => {
  const files = {
    'turbo.json': undefined,
    // 根目录的同名脚本是「跑全部包」的入口，不由 check 运行；knip 只在根目录跑
    'package.json': packageJson('root', { lint: fail('根目录的 lint 不该被运行'), knip: PASS }),
    'packages/a/package.json': packageJson('a', { typecheck: PASS, lint: fail('a 的 lint 报错') }),
    'packages/b/package.json': packageJson('b', { lint: PASS, test: fail('b 的 test 报错') }),
  }

  it('每条子命令一行状态，失败的列出是哪个包和工具的原始输出，没有脚本的跳过', async () => {
    const { exitCode, stdout, stderr } = await runCli(['check'], { cwd: workspace(files) })
    expect(stderr).toBe('')
    expect(exitCode).toBe(1)
    expect(stdout).toBe(
      [
        '✓ check typecheck（check）',
        '✗ check lint（check）',
        '  - 按下面的输出修复 packages/a（a）的 lint 报错。',
        '  packages/a（a）：',
        '    a 的 lint 报错',
        '✓ check depcheck（check）',
        '  跳过：没有包提供 depcheck 脚本',
        '✓ check knip（check）',
        '✗ check test（check）',
        '  - 按下面的输出修复 packages/b（b）的 test 报错。',
        '  packages/b（b）：',
        '    b 的 test 报错',
        '✓ check turbo（turbo-discover）',
        '  跳过：没有 turbo.json',
        '',
      ].join('\n'),
    )
  })

  it('--json：每条子命令有名字、来源、结果，data 里是每个包跑得怎么样', async () => {
    const { exitCode, items, byName } = await checkJson(workspace(files))
    expect(exitCode).toBe(1)
    expect(items.map((item) => [item.name, item.plugin, item.status])).toEqual([
      ['check typecheck', 'check', 'ok'],
      ['check lint', 'check', 'issues'],
      ['check depcheck', 'check', 'ok'],
      ['check knip', 'check', 'ok'],
      ['check test', 'check', 'issues'],
      ['check turbo', 'turbo-discover', 'ok'],
    ])
    expect(byName.lint?.data).toEqual({
      script: 'lint',
      runner: 'pnpm',
      packages: [
        { name: 'a', dir: 'packages/a', ok: false, output: 'a 的 lint 报错\n' },
        { name: 'b', dir: 'packages/b', ok: true },
      ],
    })
    expect(byName.depcheck?.data).toMatchObject({ skipped: '没有包提供 depcheck 脚本' })
    expect(byName.knip?.data?.packages).toEqual([{ name: 'root', dir: '.', ok: true }])
  })

  it('写了名字只跑写的那几个', async () => {
    const { exitCode, items } = await checkJson(workspace(files), 'typecheck', 'knip')
    expect(exitCode).toBe(0)
    expect(items.map((item) => item.name)).toEqual(['check typecheck', 'check knip'])
  })

  it('根目录是应用（dependencies 用 workspace: 依赖了子包）：根目录自己的脚本也跑', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'package.json': packageJson(
        'app',
        { lint: fail('应用的 lint 报错') },
        { dependencies: { http: 'workspace:*' } },
      ),
      'packages/http/package.json': packageJson('http', { lint: PASS }),
    })
    const { stdout } = await runCli(['check', 'lint'], { cwd: root })
    expect(stdout).toBe(
      [
        '✗ check lint（check）',
        '  - 按下面的输出修复 根目录（app）的 lint 报错。',
        '  根目录（app）：',
        '    应用的 lint 报错',
        '',
      ].join('\n'),
    )
    const { ran } = await checkJson(root, 'lint')
    expect(ran('lint')).toEqual(['app', 'http'])
  })

  it('不是 monorepo：跑根目录这一个包的脚本', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'pnpm-workspace.yaml': 'engineStrict: true\n',
      'package.json': packageJson('single', { typecheck: PASS, test: fail('测试没过') }),
    })
    const { exitCode, byName, ran } = await checkJson(root)
    expect(exitCode).toBe(1)
    expect(ran('typecheck')).toEqual(['single'])
    expect(byName.test?.data?.packages).toEqual([
      { name: 'single', dir: '.', ok: false, output: '测试没过\n' },
    ])
  })

  it('根目录的 knip 脚本失败：算在根目录头上', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'package.json': packageJson('root', { knip: fail('Unused files (1)') }),
      'packages/a/package.json': packageJson('a', {}),
    })
    const { exitCode, stdout } = await runCli(['check', 'knip'], { cwd: root })
    expect(exitCode).toBe(1)
    expect(stdout).toContain('  根目录（root）：\n    Unused files (1)\n')
  })
})

describe('有 turbo.json：经 turbo 运行', () => {
  const files = {
    'turbo.json': { tasks: { lint: {}, test: {} } },
    'package.json': packageJson(
      'root',
      { lint: fail('根目录的 lint 不该被运行') },
      { packageManager: 'pnpm@10.18.1' },
    ),
    'packages/a/package.json': packageJson('@x/a', {
      lint: fail('a 的 lint 报错'),
      test: PASS,
    }),
    'packages/b/package.json': packageJson('b', { lint: PASS, depcheck: fail('b 的依赖方向不对') }),
  }

  it('认出是哪个包失败，输出里去掉 turbo 加的前缀', async () => {
    const { exitCode, byName } = await checkJson(workspace(files), 'lint', 'test')
    expect(exitCode).toBe(1)
    expect(byName.lint?.data).toMatchObject({
      runner: 'turbo',
      packages: [
        { name: '@x/a', dir: 'packages/a', ok: false },
        { name: 'b', dir: 'packages/b', ok: true },
      ],
    })
    const output = byName.lint?.data?.packages[0]?.output ?? ''
    expect(output).toContain('a 的 lint 报错')
    expect(output).not.toContain('@x/a:lint:')
    expect(output).not.toContain('cache miss')
    expect(byName.test?.data).toEqual({
      script: 'test',
      runner: 'turbo',
      packages: [{ name: '@x/a', dir: 'packages/a', ok: true }],
    })
  })

  it('turbo.json 里没声明的任务：改成逐包运行，照样给出结果', async () => {
    const { exitCode, byName } = await checkJson(workspace(files), 'depcheck')
    expect(exitCode).toBe(1)
    expect(byName.depcheck?.data).toEqual({
      script: 'depcheck',
      runner: 'pnpm',
      packages: [{ name: 'b', dir: 'packages/b', ok: false, output: 'b 的依赖方向不对\n' }],
    })
  })

  it('有 turbo.json 却没装 turbo：这一项出错，第一行是改法，其他项照常', async () => {
    const root = workspace(files)
    rmSync(path.join(root, 'node_modules/.bin/turbo'))
    const { exitCode, byName } = await checkJson(root, 'lint', 'knip')
    expect(exitCode).toBe(2)
    expect(byName.lint).toMatchObject({
      status: 'error',
      error: {
        code: 'CHECK_TURBO_NOT_FOUND',
        message: '在仓库根目录安装 turbo（pnpm add -Dw turbo）：有 turbo.json 却没有装 turbo。',
      },
    })
    expect(byName.knip?.status).toBe('ok')
  })

  it('turbo 自己跑不起来（配置写坏了）：这一项出错，带上 turbo 的报错', async () => {
    const root = workspace({ ...files, 'turbo.json': '{ "tasks": { "lint": ' })
    const { exitCode, byName } = await checkJson(root, 'lint')
    expect(exitCode).toBe(2)
    expect(byName.lint?.error?.code).toBe('CHECK_TURBO_FAILED')
    expect(byName.lint?.error?.message).toContain(
      'turbo run lint 没有跑起来，按它的报错修好后重试：',
    )
  })
})

describe('--changed：只查这次改动影响到的包', () => {
  /** app 依赖 ui，docs 独立；每个包都有 lint */
  function repository(hasTurbo: boolean): string {
    const root = workspace({
      'turbo.json': hasTurbo ? { tasks: { lint: {} } } : undefined,
      'package.json': packageJson('root', { knip: PASS }, { packageManager: 'pnpm@10.18.1' }),
      'README.md': '# 说明\n',
      'packages/app/package.json': packageJson(
        'app',
        { lint: PASS },
        { dependencies: { ui: 'workspace:*' } },
      ),
      'packages/ui/package.json': packageJson('ui', { lint: PASS }),
      'packages/ui/src/index.ts': 'export const ui = 1\n',
      'packages/docs/package.json': packageJson('docs', { lint: PASS }),
      'packages/docs/index.md': '# 文档\n',
    })
    commitAll(root)
    return root
  }

  it.each([
    ['没有 turbo', false],
    ['有 turbo', true],
  ])('%s：改了 ui，只查 ui 和依赖它的 app', async (_, hasTurbo) => {
    const root = repository(hasTurbo)
    writeFileSync(path.join(root, 'packages/ui/src/index.ts'), 'export const ui = 2\n')
    const { exitCode, byName, ran } = await checkJson(root, '--changed', 'lint', 'knip')
    expect(exitCode).toBe(0)
    expect(ran('lint')).toEqual(['app', 'ui'])
    expect(byName.lint?.data?.runner).toBe(hasTurbo ? 'turbo' : 'pnpm')
    // Knip 看的是整个仓库，只要有包受影响就跑
    expect(ran('knip')).toEqual(['root'])
  })

  it('分支上已经提交的改动也在范围里', async () => {
    const root = repository(false)
    git(root, 'checkout', '--quiet', '-b', 'feature')
    writeFileSync(path.join(root, 'packages/docs/index.md'), '# 改了\n')
    git(root, 'commit', '--quiet', '--all', '--message', 'docs: 改文档')
    const { ran } = await checkJson(root, '--changed', 'lint')
    expect(ran('lint')).toEqual(['docs'])
  })

  it('什么都没改、或只改了根目录的文档：各条子命令都跳过', async () => {
    const root = repository(false)
    writeFileSync(path.join(root, 'README.md'), '# 改了\n')
    const { exitCode, stdout } = await runCli(['check', '--changed', 'lint', 'knip'], {
      cwd: root,
    })
    expect(exitCode).toBe(0)
    expect(stdout).toBe(
      [
        '✓ check lint（check）',
        '  跳过：这次改动没有影响到任何包',
        '✓ check knip（check）',
        '  跳过：这次改动没有影响到任何包',
        '',
      ].join('\n'),
    )
  })

  it('影响到的包里没有这个脚本：跳过，说明是没有脚本', async () => {
    const root = repository(false)
    writeFileSync(path.join(root, 'packages/ui/src/index.ts'), 'export const ui = 2\n')
    const { stdout } = await runCli(['check', '--changed', 'test'], { cwd: root })
    expect(stdout).toBe('✓ check test（check）\n  跳过：这次改动影响到的包里没有 test 脚本\n')
  })

  it('改了不属于任何子包的根目录文件：查所有包', async () => {
    const root = repository(false)
    writeFileSync(path.join(root, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n# 改了\n")
    const { ran } = await checkJson(root, '--changed', 'lint')
    expect(ran('lint')).toEqual(['app', 'docs', 'ui'])
  })

  it('check turbo：这次改动没碰 package.json、turbo.json 和 tsconfig 时跳过，碰了才跑', async () => {
    const root = repository(true)
    writeFileSync(path.join(root, 'packages/ui/src/index.ts'), 'export const ui = 2\n')
    const untouched = await runCli(['check', '--changed', 'turbo'], { cwd: root })
    expect(untouched.stdout).toBe(
      '✓ check turbo（turbo-discover）\n  跳过：这次改动没有碰 package.json、turbo.json 和 tsconfig\n',
    )

    // lint:fix 会改源码却开了缓存：配置可疑
    writeFileSync(path.join(root, 'turbo.json'), '{ "tasks": { "lint": {}, "lint:fix": {} } }\n')
    writeFileSync(
      path.join(root, 'packages/ui/package.json'),
      JSON.stringify(packageJson('ui', { lint: PASS, 'lint:fix': 'eslint . --fix' })),
    )
    const touched = await runCli(['check', '--changed', 'turbo'], { cwd: root })
    expect(touched.exitCode).toBe(1)
    expect(touched.stdout).toContain('✗ check turbo（turbo-discover）')
  })

  it('不在 git 仓库里：每个要算改动的子命令都报同一个错，第一行是改法', async () => {
    const root = workspace({
      'turbo.json': undefined,
      'packages/a/package.json': packageJson('a', { lint: PASS }),
    })
    const { exitCode, byName } = await checkJson(root, '--changed', 'lint')
    expect(exitCode).toBe(2)
    expect(byName.lint?.error?.code).toBe('AFFECTED_NOT_GIT')
  })
})

describe('其他插件往 check 里加子命令', () => {
  const plugin = (name: string): Record<string, string> => ({
    'ruleo.config.ts': `
import { definePlugin, defineConfig } from '${API}'

const team = definePlugin({
  name: 'team',
  apiVersion: 1,
  subcommands: {
    check: {
      '${name}': {
        description: '多语言文案的键是否齐全',
        // 子命令拿到的是 check 的参数
        run: async () => ({ run: ({ args }) => ({ ok: true, data: { changed: args.changed ?? false } }) }),
      },
    },
  },
})

export default defineConfig({ plugins: [team()] })
`,
  })

  it('排在内置的子命令后面，输出里标明来自哪个插件，也拿得到 --changed', async () => {
    const root = workspace({
      'turbo.json': undefined,
      ...plugin('i18n-keys'),
      'packages/a/package.json': packageJson('a', { lint: PASS }),
    })
    commitAll(root)
    const { exitCode, stdout } = await runCli(['check'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stdout.trimEnd().split('\n').at(-1)).toBe('✓ check i18n-keys（team）')

    const help = await runCli(['check', '--help'], { cwd: root })
    expect(help.stdout).toMatch(/lint\s+lint：各包的 lint 脚本$/mu)
    expect(help.stdout).toMatch(/turbo\s+.*（turbo-discover）/u)
    expect(help.stdout).toMatch(/i18n-keys\s+多语言文案的键是否齐全（team）/u)
    expect(help.stdout).toContain('[--changed]')

    const { stdout: json } = await runCli(['check', 'i18n-keys', '--changed', '--json'], {
      cwd: root,
    })
    expect(JSON.parse(json)).toMatchObject({
      items: [{ name: 'check i18n-keys', plugin: 'team', data: { changed: true } }],
    })
  })

  it('和内置的子命令重名时报错，不按加载顺序决定谁生效', async () => {
    const root = workspace({ 'turbo.json': undefined, ...plugin('lint') })
    const { exitCode, stderr } = await runCli(['check'], { cwd: root })
    expect(exitCode).toBe(2)
    expect(stderr.trim()).toBe(
      '插件「team」和「check」都注册了子命令 check lint：给其中一个换个名字。',
    )
  })
})
