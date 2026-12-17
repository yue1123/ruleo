/**
 * generate：临时目录里真实的生成器仓库（部分用例是 git 仓库，测 ref）和真实的 pnpm 工作区，进程内运行（runCli）。
 * 期望的文件内容照模板和变量的规则手写，不从实现算。报错的用例在 errors.test.ts。
 */

import path from 'node:path'
import { userInfo } from 'node:os'
import { it, expect, describe } from 'vitest'
import { spawnSync } from 'node:child_process'
import { styleText, stripVTControlCharacters } from 'node:util'
import {
  cpSync,
  rmSync,
  statSync,
  chmodSync,
  mkdirSync,
  readdirSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { BIN, git, runBin, project, commitAll } from '../helpers.ts'
import {
  PAGE,
  MANIFEST,
  readFile,
  appProject,
  expectError,
  generateJson,
  templateRepository,
} from './helpers.ts'

const VUE_PAGE = `<script setup lang="ts">
import { useUserProfileQuery } from '@/api/user-profile'
</script>

<template>
  <Layout name="default" title=""><IdPage /></Layout>
</template>
`
const PAGE_ARGUMENTS = ['new', 'page', 'users/[id]', '--set', 'api=user-profile']
const WEB_PAGE = 'packages/web/src/pages/users/[id].vue'
const WEB_TEST = 'packages/web/src/pages/users/[id].test.ts'

function setup(): { root: string; repository: string; web: string } {
  const repository = templateRepository()
  const root = appProject(repository)
  return { root, repository, web: path.join(root, 'packages/web') }
}

describe('子命令', () => {
  /** `--json` 里的每一项，去掉每次都不一样的耗时 */
  async function itemsOf(cwd: string, ...argv: string[]): Promise<unknown[]> {
    const { stdout } = await runCli(['generate', ...argv, '--json'], { cwd })
    const { items } = JSON.parse(stdout) as { items: { durationMs: number }[] }
    return items.map(({ durationMs: _, ...item }) => item)
  }

  it('只写 generate 等同于 generate list，list 的参数也能用', async () => {
    const { web, repository } = setup()
    const items = await itemsOf(web)
    expect(items).toEqual(await itemsOf(web, 'list'))
    expect(items).toMatchObject([{ name: 'generate list', plugin: 'generate', ok: true }])

    const unconfigured = path.join(appProject(undefined), 'packages/web')
    expect(await itemsOf(unconfigured, '--source', repository)).toEqual(
      await itemsOf(unconfigured, 'list', '--source', repository),
    )
  })

  it('new 的 --json 里 name 是全名', async () => {
    const { web } = setup()
    expect(await itemsOf(web, ...PAGE_ARGUMENTS)).toMatchObject([
      { name: 'generate new', plugin: 'generate', ok: true },
    ])
  })

  // 解析参数时就报，不用先拉取模板仓库：这个项目没有配置来源，拉取的话会报 GENERATE_NO_SOURCE
  it.each([
    {
      name: '旧写法，漏了 new',
      argv: ['page', 'users/[id]'],
      code: 'UNKNOWN_SUBCOMMAND',
      message:
        'generate 没有 page 这个子命令：可以写 list、new，运行 pnpm ruleo generate --help 查看各自做什么。',
    },
    {
      name: '没写生成器名',
      argv: ['new'],
      code: 'MISSING_ARGUMENT',
      message:
        '缺少位置参数 <generator>：pnpm ruleo generate new <generator> <name>（生成器名，pnpm ruleo generate list 列出全部）。',
    },
    {
      name: '没写名字',
      argv: ['new', 'page'],
      code: 'MISSING_ARGUMENT',
      message:
        '缺少位置参数 <name>：pnpm ruleo generate new <generator> <name>（要生成的东西的名字，写法见 pnpm ruleo generate list 里的例子）。',
    },
    {
      name: '给 list 写了 new 的参数',
      argv: ['list', '--package', '@x/web'],
      code: 'UNKNOWN_OPTION',
      message:
        'generate list 没有 --package 这个参数（它是 generate new 的参数）：运行 pnpm ruleo generate list --help 查看用法。',
    },
  ])('$name：$code', async ({ argv, code, message }) => {
    await expectError(path.join(appProject(undefined), 'packages/web'), argv, code, message)
  })
})

describe('列出生成器', () => {
  it('文字：每个生成器一条能直接运行的用法（带上必填选项）、写到哪里、选项', async () => {
    const { web } = setup()
    const { exitCode, stdout, stderr } = await runCli(['generate', 'list'], { cwd: web })
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    expect(stdout).toContain(
      [
        '  page  新建一个页面（约定式路由）',
        "    用法  pnpm ruleo generate new page 'users/[id]' --set api=<值>",
        '    名字  页面路径，相对 src/pages/，不带扩展名',
        '    写到  目标包的目录，按包的框架选 vue、react 版本',
        '    选项  --set title=<值>            页面标题（默认空）',
        '          --set layout=default|blank  布局（默认 default）',
        '          --set api=<值>              用到的接口模块（必填）',
      ].join('\n'),
    )
    expect(stdout).toContain(
      '  api  新建一个接口模块\n    用法  pnpm ruleo generate new api user-profile\n',
    )
    expect(stdout).toContain('  package  新建一个包\n')
    expect(stdout).toContain('    写到  仓库根目录\n')
    // 不接着终端：没有颜色码
    expect(stdout).toBe(stripVTControlCharacters(stdout))
  })

  it('接着终端时生成器名加粗', async () => {
    const { web } = setup()
    const { stdout } = await runCli(['generate', 'list'], { cwd: web, stdoutIsTTY: true })
    expect(stdout).toContain(`  ${styleText('bold', 'page', { validateStream: false })}  `)
  })

  it('--json：data 里是完整的声明，加上生成器名和默认的 base', async () => {
    const { web, repository } = setup()
    const { exitCode, ok, data } = await generateJson(web, 'list')
    expect({ exitCode, ok }).toEqual({ exitCode: 0, ok: true })
    expect(data).toEqual({
      source: `${repository}（工作区，包括未提交的改动）`,
      generators: [
        { generator: 'page', base: 'package', ...PAGE },
        { generator: 'store', base: 'package', options: {}, ...MANIFEST.generators.store },
        { generator: 'api', base: 'package', options: {}, ...MANIFEST.generators.api },
        { generator: 'package', options: {}, ...MANIFEST.generators.package },
      ],
    })
  })
})

describe('生成', () => {
  it('Vue 包用 vue 版本：路径和内容里的变量换成值，去掉 .template，没写的选项用默认值', async () => {
    const { root, repository, web } = setup()
    const { exitCode, ok, data } = await generateJson(web, ...PAGE_ARGUMENTS)
    expect({ exitCode, ok }).toEqual({ exitCode: 0, ok: true })
    expect(data).toEqual({
      generator: 'page',
      framework: 'vue',
      source: `${repository}（工作区，包括未提交的改动）`,
      files: [
        { path: WEB_TEST, status: 'create' },
        { path: WEB_PAGE, status: 'create' },
      ],
    })
    expect(readFile(root, WEB_PAGE)).toBe(VUE_PAGE)
    expect(readFile(root, WEB_TEST)).toBe('// users/[id] 的测试')
  })

  it('React 包用 react 版本', async () => {
    const { root } = setup()
    const { data } = await generateJson(path.join(root, 'packages/admin'), ...PAGE_ARGUMENTS)
    expect(data).toMatchObject({
      framework: 'react',
      files: [{ path: 'packages/admin/src/pages/users/[id].tsx', status: 'create' }],
    })
    expect(readFile(root, 'packages/admin/src/pages/users/[id].tsx')).toBe(
      'export function IdPage() {\n  return USER_PROFILE\n}\n',
    )
  })

  it('--package 写包名或目录，从仓库里的任何目录运行都一样', async () => {
    const { root } = setup()
    await generateJson(root, ...PAGE_ARGUMENTS, '--package', '@x/admin')
    await generateJson(
      path.join(root, 'packages/admin'),
      'new',
      'store',
      'cart',
      '--package',
      'packages/web',
    )
    expect(readFile(root, 'packages/admin/src/pages/users/[id].tsx')).toBeDefined()
    expect(readFile(root, 'packages/web/src/stores/cart.ts')).toBe(
      "export const useCartStore = defineStore('cart', {})\n",
    )
  })

  it('不分框架的生成器不看包的框架', async () => {
    const { root } = setup()
    const { data } = await generateJson(
      path.join(root, 'packages/lib'),
      'new',
      'api',
      'user-profile',
    )
    expect(data).toEqual(expect.not.objectContaining({ framework: expect.anything() }))
    expect(readFile(root, 'packages/lib/src/api/user-profile.ts')).toBe(
      "export const userProfileUrl = '/user-profile'\n",
    )
  })

  it('base 是 root 的生成器写到仓库根目录下，不管在哪个包里运行', async () => {
    const { root, web } = setup()
    const { data } = await generateJson(web, 'new', 'package', 'date-utils')
    expect(data).toMatchObject({
      files: [
        { path: 'packages/date-utils/package.json', status: 'create' },
        { path: 'packages/date-utils/src/index.ts', status: 'create' },
      ],
    })
    expect(readFile(root, 'packages/date-utils/package.json')).toBe('{ "name": "@x/date-utils" }\n')
    expect(readFile(root, 'packages/date-utils/src/index.ts')).toBe('')
    expect(readFile(root, 'packages/web/packages/date-utils/package.json')).toBeUndefined()
  })

  it('根目录本身是应用（认得出框架）时，在根目录运行就写到根目录；不是应用时可以写 --package .', async () => {
    const repository = templateRepository()
    const app = appProject(repository, {
      'package.json': { name: 'app', dependencies: { vue: '^3.5.0', '@x/lib': 'workspace:*' } },
    })
    await generateJson(app, 'new', 'store', 'cart')
    expect(readFile(app, 'src/stores/cart.ts')).toBeDefined()

    const root = appProject(repository)
    await generateJson(root, 'new', 'api', 'user', '--package', '.')
    expect(readFile(root, 'src/api/user.ts')).toBeDefined()
  })

  it('名字里的数字留在词里：目录名和包名一致', async () => {
    const { root } = setup()
    await generateJson(root, 'new', 'package', 'i18n')
    expect(readFile(root, 'packages/i18n/package.json')).toBe('{ "name": "@x/i18n" }\n')
  })

  it('__tests__ 这类约定的目录名不是变量，原样保留', async () => {
    const repository = templateRepository({
      'generators/api/src/api/__tests__/__name__.test.ts': '',
      'generators/api/src/api/__mocks__/__name__.ts': '',
    })
    const library = path.join(appProject(repository), 'packages/lib')
    const { data } = await generateJson(library, 'new', 'api', 'user')
    expect(data).toMatchObject({
      files: [
        { path: 'packages/lib/src/api/__mocks__/user.ts' },
        { path: 'packages/lib/src/api/user.ts' },
        { path: 'packages/lib/src/api/__tests__/user.test.ts' },
      ],
    })
  })

  it('不是 UTF-8 的文件（图片）按字节复制，重复运行时算相同；--patch 放不下，报错', async () => {
    const repository = templateRepository()
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x3c, 0x25])
    writeFileSync(path.join(repository, 'generators/api/src/api/logo.png'), bytes)
    const root = appProject(repository)
    const library = path.join(root, 'packages/lib')
    const patch = await runCli(['generate', 'new', 'api', 'user', '--patch'], { cwd: library })
    expect({ exitCode: patch.exitCode, stdout: patch.stdout }).toEqual({ exitCode: 2, stdout: '' })
    expect(patch.stderr.split('\n', 1)[0]).toBe(
      '去掉 --patch 直接生成：packages/lib/src/api/logo.png 不是文本文件，放不进补丁。',
    )
    await generateJson(library, 'new', 'api', 'user')
    expect(readFileSync(path.join(library, 'src/api/logo.png')).equals(bytes)).toBe(true)
    const again = await generateJson(library, 'new', 'api', 'user')
    expect(again.data).toMatchObject({ files: [{ status: 'unchanged' }, { status: 'unchanged' }] })
    writeFileSync(path.join(library, 'src/api/logo.png'), Buffer.from([0xfe]))
    const changed = await generateJson(library, 'new', 'api', 'user')
    expect(changed.exitCode).toBe(1)
  })

  it('模板目录里的 .DS_Store、node_modules 不生成', async () => {
    const repository = templateRepository({
      'generators/api/.DS_Store': 'x',
      'generators/api/node_modules/a/index.js': 'x',
    })
    const library = path.join(appProject(repository), 'packages/lib')
    const { data } = await generateJson(library, 'new', 'api', 'user')
    expect((data as { files: unknown[] }).files).toEqual([
      { path: 'packages/lib/src/api/user.ts', status: 'create' },
    ])
  })

  it('directory 是名字去掉最后一段；只有一段时是空的，放进路径会拼出空的段而报错', async () => {
    const repository = templateRepository({
      'generators/api/src/pages/__directory__/components/__name__.ts':
        "export const directory = '<%= directory %>'\n",
    })
    const root = appProject(repository)
    const library = path.join(root, 'packages/lib')
    await generateJson(library, 'new', 'api', 'users/admin/user-card')
    expect(readFile(root, 'packages/lib/src/pages/users/admin/components/user-card.ts')).toBe(
      "export const directory = 'users/admin'\n",
    )
    const { exitCode, error } = await generateJson(library, 'new', 'api', 'user-card')
    expect({ exitCode, code: error?.code }).toEqual({ exitCode: 2, code: 'GENERATE_INVALID_PATH' })
  })

  it('--set 写的值代替默认值', async () => {
    const { root, web } = setup()
    await generateJson(web, ...PAGE_ARGUMENTS, '--set', 'layout=blank', '--set', 'title=用户')
    expect(readFile(root, WEB_PAGE)).toContain('<Layout name="blank" title="用户">')
  })

  it('文字：每个文件一行，最后提示接着检查', async () => {
    const { web } = setup()
    const { exitCode, stdout } = await runCli(['generate', ...PAGE_ARGUMENTS], { cwd: web })
    expect(exitCode).toBe(0)
    expect(stdout).toBe(
      [
        '✓ generate new（generate）',
        '',
        `  新建  ${WEB_TEST}`,
        `  新建  ${WEB_PAGE}`,
        '',
        '  接着运行 pnpm ruleo check --changed，检查生成的文件。',
        '',
      ].join('\n'),
    )
  })
})

describe('已有的文件', () => {
  it('重复运行：已存在且内容相同的不动，只补上缺的，结果和第一次一样', async () => {
    const { root, web } = setup()
    await runCli(['generate', ...PAGE_ARGUMENTS], { cwd: web })
    const again = await generateJson(web, ...PAGE_ARGUMENTS)
    expect({ exitCode: again.exitCode, ok: again.ok }).toEqual({ exitCode: 0, ok: true })
    expect(again.data).toMatchObject({
      files: [
        { path: WEB_TEST, status: 'unchanged' },
        { path: WEB_PAGE, status: 'unchanged' },
      ],
    })

    // 只缺这一个
    rmSync(path.join(root, WEB_TEST))
    const { stdout } = await runCli(['generate', ...PAGE_ARGUMENTS], { cwd: web })
    expect(stdout).toContain(`\n  新建          ${WEB_TEST}\n  已存在且相同  ${WEB_PAGE}\n`)
    expect(readFile(root, WEB_TEST)).toBe('// users/[id] 的测试')
  })

  it('有冲突时一个文件都不写：内容不同的文件、同名的目录都算冲突', async () => {
    const { root, web } = setup()
    mkdirSync(path.join(root, 'packages/web/src/pages/users'), { recursive: true })
    writeFileSync(path.join(root, WEB_PAGE), '<template>我自己写的</template>\n')
    const { exitCode, ok, data, issues } = await generateJson(web, ...PAGE_ARGUMENTS)
    expect({ exitCode, ok }).toEqual({ exitCode: 1, ok: false })
    expect(data).toMatchObject({
      files: [
        { path: WEB_TEST, status: 'create' },
        { path: WEB_PAGE, status: 'conflict' },
      ],
    })
    expect(issues).toEqual([
      {
        message: '换一个名字，或先删掉、挪走这个文件：它已经存在，内容和要生成的不一样。',
        file: WEB_PAGE,
      },
    ])
    // 文字：位置在前，「一个都没写」在正文里说一次
    const { stdout } = await runCli(['generate', ...PAGE_ARGUMENTS], { cwd: web })
    expect(stdout).toBe(
      `✗ generate new（generate）\n  - ${WEB_PAGE}  换一个名字，或先删掉、挪走这个文件：它已经存在，内容和要生成的不一样。\n\n  有冲突，这次一个文件都没写。\n`,
    )
    expect(readFile(root, WEB_TEST)).toBeUndefined()
    expect(readFile(root, WEB_PAGE)).toBe('<template>我自己写的</template>\n')

    mkdirSync(path.join(root, 'packages/web/src/stores/cart.ts'), { recursive: true })
    const directory = await generateJson(web, 'new', 'store', 'cart')
    expect(directory.data).toMatchObject({
      files: [{ path: 'packages/web/src/stores/cart.ts', status: 'conflict' }],
    })
  })
})

describe('已有的东西挡住了要写的路径', () => {
  it('上级路径是文件：算冲突，指出是哪个，一个文件都不写', async () => {
    const { root, web } = setup()
    const blocker = 'packages/web/src/pages/users'
    mkdirSync(path.join(root, 'packages/web/src/pages'), { recursive: true })
    writeFileSync(path.join(root, blocker), '')
    const { exitCode, data, issues } = await generateJson(
      web,
      'new',
      'page',
      'users/list/a',
      '--set',
      'api=x',
    )
    expect(exitCode).toBe(1)
    expect(data).toMatchObject({ files: [{ status: 'conflict' }, { status: 'conflict' }] })
    expect(issues?.[0]).toEqual({
      message: `换一个名字，或先挪走 ${blocker}：它不是目录，这个文件放不进去。`,
      file: 'packages/web/src/pages/users/list/a.test.ts',
    })
  })

  it('同名的失效符号链接：算冲突；上级目录是指向目录的符号链接时照常写', async () => {
    const { root, web } = setup()
    mkdirSync(path.join(root, 'packages/web/src'))
    mkdirSync(path.join(root, 'shared'))
    symlinkSync('../../../shared', path.join(root, 'packages/web/src/stores'))
    symlinkSync('nowhere', path.join(root, 'shared/cart.ts'))
    const { exitCode, data } = await generateJson(web, 'new', 'store', 'cart')
    expect(exitCode).toBe(1)
    expect(data).toMatchObject({ files: [{ status: 'conflict' }] })
    await generateJson(web, 'new', 'store', 'order')
    expect(readFile(root, 'shared/order.ts')).toBeDefined()
  })

  // root 用户不受权限限制
  it.skipIf(userInfo().uid === 0)('写不进去（没有权限）：报使用者能修的错', async () => {
    const { root, web } = setup()
    const directory = path.join(root, 'packages/web/src/stores')
    mkdirSync(directory, { recursive: true })
    chmodSync(directory, 0o555)
    const { exitCode, error } = await generateJson(web, 'new', 'store', 'cart')
    chmodSync(directory, 0o755)
    expect({ exitCode, code: error?.code }).toEqual({ exitCode: 2, code: 'GENERATE_WRITE_FAILED' })
    expect(error?.message).toContain('检查 packages/web/src/stores/cart.ts 能不能写')
  })
})

describe('写不出来、看不了的位置', () => {
  it.skipIf(process.platform === 'win32')(
    '写到一半失败（磁盘满了）：不留下半截文件，修好后再运行一次就补齐',
    () => {
      const repository = templateRepository({
        'generators/api/src/api/a.ts': 'ok\n',
        'generators/api/src/api/b.ts': 'line\n'.repeat(4000),
      })
      const root = appProject(repository)
      const library = path.join(root, 'packages/lib')
      // 限制单个文件的大小来模拟磁盘满了：忽略 SIGXFSZ 以后写入报 EFBIG
      const limited = spawnSync(
        '/bin/sh',
        [
          '-c',
          `trap '' XFSZ; ulimit -f 8; exec "$0" "$@"`,
          process.execPath,
          BIN,
          'generate',
          'new',
          'api',
          'user',
        ],
        {
          cwd: library,
          encoding: 'utf8',
          env: { ...process.env, NODE_DISABLE_COMPILE_CACHE: '1' },
        },
      )
      expect(limited.status).toBe(2)
      expect(limited.stderr).toMatch(/^检查 packages\/lib\/src\/api\/b\.ts 能不能写/u)
      expect(readFile(root, 'packages/lib/src/api/a.ts')).toBe('ok\n')
      expect(readFile(root, 'packages/lib/src/api/b.ts')).toBeUndefined()

      const again = runBin(library, ['generate', 'new', 'api', 'user'])
      expect(again.status, again.stderr).toBe(0)
      expect(readFile(root, 'packages/lib/src/api/b.ts')).toHaveLength(20_000)
    },
  )

  it('上级目录经符号链接指到仓库外面：算冲突，不写到外面', async () => {
    const { root, web } = setup()
    const outside = project({})
    mkdirSync(path.join(root, 'packages/web/src'))
    symlinkSync(outside, path.join(root, 'packages/web/src/stores'))
    const { exitCode, data, issues } = await generateJson(web, 'new', 'store', 'cart')
    expect(exitCode).toBe(1)
    expect(data).toMatchObject({ files: [{ status: 'conflict' }] })
    expect(issues).toEqual([
      {
        message: `换一个名字，或先挪走、改掉这个符号链接：packages/web/src/stores 指到了仓库外面（${outside}）。`,
        file: 'packages/web/src/stores/cart.ts',
      },
    ])
    expect(readdirSync(outside)).toEqual([])
  })

  it('包自己是指到仓库外面的符号链接：选了它就写进去', async () => {
    const repository = templateRepository()
    const outside = project({ 'package.json': { name: '@x/linked' } })
    const root = appProject(repository)
    symlinkSync(outside, path.join(root, 'packages/linked'))
    const { exitCode } = await generateJson(root, 'new', 'api', 'user', '--package', '@x/linked')
    expect(exitCode).toBe(0)
    expect(readFile(outside, 'src/api/user.ts')).toBeDefined()
  })

  it('上级目录是循环的符号链接：算冲突，不说插件出错', async () => {
    const { root, web } = setup()
    mkdirSync(path.join(root, 'packages/web/src'))
    symlinkSync('stores', path.join(root, 'packages/web/src/stores'))
    const { exitCode, issues } = await generateJson(web, 'new', 'store', 'cart')
    expect(exitCode).toBe(1)
    expect(issues?.[0]?.message).toBe(
      '换一个名字，或先挪走 packages/web/src/stores：它不是目录，这个文件放不进去。',
    )
  })

  // root 用户不受权限限制
  it.skipIf(userInfo().uid === 0)('没有读权限：报使用者能修的错', async () => {
    const { root, web } = setup()
    const directory = path.join(root, 'packages/web/src/stores')
    mkdirSync(directory, { recursive: true })
    writeFileSync(path.join(directory, 'cart.ts'), '')
    chmodSync(path.join(directory, 'cart.ts'), 0)
    const file = await generateJson(web, 'new', 'store', 'cart')
    chmodSync(directory, 0)
    const parent = await generateJson(web, 'new', 'store', 'cart')
    chmodSync(directory, 0o755)
    for (const { exitCode, error } of [file, parent]) {
      expect({ exitCode, code: error?.code }).toEqual({ exitCode: 2, code: 'GENERATE_READ_FAILED' })
      expect(error?.message.split('\n', 1)[0]).toBe(
        '检查 packages/web/src/stores/cart.ts 和它上级目录的读权限，修好后再运行一次：看不了那里现在有什么，这次一个文件都没写。',
      )
    }
  })

  it('名字太长：报使用者能修的错', async () => {
    const { root, web } = setup()
    mkdirSync(path.join(root, 'packages/web/src/stores'), { recursive: true })
    const name = 'a'.repeat(300)
    const { exitCode, error } = await generateJson(web, 'new', 'store', name)
    expect({ exitCode, code: error?.code }).toEqual({ exitCode: 2, code: 'GENERATE_INVALID_PATH' })
    expect(error?.message).toContain('换一个短一点的名字或 --set 的值')
  })
})

describe.skipIf(process.platform === 'win32')('可执行权限', () => {
  function withScript(): string {
    const repository = templateRepository({ 'generators/api/bin/__name__.sh': '#!/bin/sh\n' })
    chmodSync(path.join(repository, 'generators/api/bin/__name__.sh'), 0o755)
    return repository
  }

  it('模板里能直接执行的，写出来也能；--patch 里是 100755', async () => {
    const root = appProject(withScript())
    const library = path.join(root, 'packages/lib')
    const { stdout } = await runCli(['generate', 'new', 'api', 'user', '--patch'], { cwd: library })
    expect(stdout).toContain('b/packages/lib/bin/user.sh\nnew file mode 100755\n')
    expect(stdout).toContain('b/packages/lib/src/api/user.ts\nnew file mode 100644\n')
    await generateJson(library, 'new', 'api', 'user')
    const isExecutable = (file: string): boolean =>
      (statSync(path.join(library, file)).mode & 0o111) !== 0
    expect(isExecutable('bin/user.sh')).toBe(true)
    expect(isExecutable('src/api/user.ts')).toBe(false)
  })

  it('已经存在、内容相同只差权限的不动', async () => {
    const library = path.join(appProject(withScript()), 'packages/lib')
    await generateJson(library, 'new', 'api', 'user')
    chmodSync(path.join(library, 'bin/user.sh'), 0o644)
    const { data } = await generateJson(library, 'new', 'api', 'user')
    expect(data).toMatchObject({ files: [{ status: 'unchanged' }, { status: 'unchanged' }] })
    expect(statSync(path.join(library, 'bin/user.sh')).mode & 0o777).toBe(0o644)
  })
})

describe('--patch', () => {
  /** 工作区提交进 git，--patch 的输出写成文件交给 git apply */
  async function applyPatch(root: string, cwd: string, argv: string[]): Promise<string> {
    const { exitCode, stdout, stderr } = await runCli(['generate', ...argv, '--patch'], { cwd })
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    const file = path.join(project({}), 'generate.patch')
    writeFileSync(file, stdout)
    git(root, 'apply', file)
    return stdout
  }

  it('不写文件；git apply 补丁后再生成一次，文件都是已存在且相同', async () => {
    const { root, web } = setup()
    commitAll(root)
    const page = await runCli(['generate', ...PAGE_ARGUMENTS, '--patch'], { cwd: web })
    expect(readFile(root, WEB_PAGE)).toBeUndefined()
    expect(page.stdout).toBe(
      [
        `diff --git a/${WEB_TEST} b/${WEB_TEST}`,
        'new file mode 100644',
        '--- /dev/null',
        `+++ b/${WEB_TEST}`,
        '@@ -0,0 +1 @@',
        '+// users/[id] 的测试',
        String.raw`\ No newline at end of file`,
        `diff --git a/${WEB_PAGE} b/${WEB_PAGE}`,
        'new file mode 100644',
        '--- /dev/null',
        `+++ b/${WEB_PAGE}`,
        '@@ -0,0 +1,7 @@',
        ...VUE_PAGE.trimEnd()
          .split('\n')
          .map((line) => `+${line}`),
        '',
      ].join('\n'),
    )

    await applyPatch(root, web, PAGE_ARGUMENTS)
    // 空文件和根目录下的路径
    await applyPatch(root, web, ['new', 'package', 'date-utils'])
    for (const argv of [PAGE_ARGUMENTS, ['new', 'package', 'date-utils']]) {
      const { exitCode, data } = await generateJson(web, ...argv)
      expect(exitCode).toBe(0)
      const files = (data as { files: { status: string }[] }).files
      expect(files.map((file) => file.status)).toEqual(['unchanged', 'unchanged'])
    }
  })

  it('项目在 git 仓库的子目录里：路径从 git 的根目录算，在哪边 git apply 都写对地方', async () => {
    for (const cwd of ['.', 'frontend']) {
      const outer = project({})
      const inner = path.join(outer, 'frontend')
      cpSync(appProject(templateRepository()), inner, { recursive: true })
      commitAll(outer)
      const { stdout } = await runCli(['generate', 'new', 'store', 'cart', '--patch'], {
        cwd: path.join(inner, 'packages/web'),
      })
      const file = path.join(project({}), 'generate.patch')
      writeFileSync(file, stdout)
      git(path.join(outer, cwd), 'apply', file)
      expect(readFile(inner, 'packages/web/src/stores/cart.ts')).toBeDefined()
    }
  })

  it('全都已存在且相同时补丁是空的；有冲突时补丁是空的，冲突写到 stderr', async () => {
    const { root, web } = setup()
    await runCli(['generate', ...PAGE_ARGUMENTS], { cwd: web })
    const same = await runCli(['generate', ...PAGE_ARGUMENTS, '--patch'], { cwd: web })
    expect({ exitCode: same.exitCode, stdout: same.stdout }).toEqual({ exitCode: 0, stdout: '' })
    // 内核说一声没有补丁，免得像是没运行
    expect(same.stderr).toContain('generate new 这次没有给出补丁')

    writeFileSync(path.join(root, WEB_PAGE), 'changed\n')
    const conflict = await runCli(['generate', ...PAGE_ARGUMENTS, '--patch'], { cwd: web })
    expect({ exitCode: conflict.exitCode, stdout: conflict.stdout }).toEqual({
      exitCode: 1,
      stdout: '',
    })
    expect(conflict.stderr).toContain(`${WEB_PAGE}  换一个名字`)
    expect(conflict.stderr).toContain('有冲突，这次一个文件都没写。')
  })
})

describe('来源', () => {
  it('本地目录没写 ref 时读工作区，包括未提交的改动；写了 ref 时拉那个版本', async () => {
    const repository = templateRepository()
    commitAll(repository)
    git(repository, 'tag', 'v1')
    const changed = {
      ...MANIFEST,
      generators: { ...MANIFEST.generators, page: { ...PAGE, description: '改过的' } },
    }
    writeFileSync(path.join(repository, 'generators.json'), JSON.stringify(changed))

    const description = async (cwd: string, ...argv: string[]): Promise<unknown> => {
      const { data } = await generateJson(cwd, 'list', ...argv)
      const { source, generators } = data as {
        source: string
        generators: { description: string }[]
      }
      return { source, page: generators[0]?.description }
    }
    const root = appProject(repository)
    expect(await description(root)).toEqual({
      source: `${repository}（工作区，包括未提交的改动，不含 .gitignore 忽略的文件）`,
      page: '改过的',
    })
    expect(await description(root, '--ref', 'v1')).toEqual({
      source: `${repository}#v1`,
      page: PAGE.description,
    })

    // 写在配置里的 ref 一样生效；配置里的本地目录相对仓库根目录
    const pinned = appProject(undefined)
    writeFileSync(
      path.join(pinned, 'ruleo.config.ts'),
      `export default { generate: { source: ${JSON.stringify(path.relative(pinned, repository))}, ref: 'v1' } }\n`,
    )
    expect(await description(path.join(pinned, 'packages/web'))).toEqual({
      source: `${repository}#v1`,
      page: PAGE.description,
    })
  })

  it('--source 代替配置里的仓库，相对路径按当前目录算；配置里的 ref 不跟过去', async () => {
    const other = templateRepository({
      'generators.json': {
        schemaVersion: 1,
        generators: { widget: { ...MANIFEST.generators.api, description: '另一个仓库的' } },
      },
    })
    // 配置里的仓库不是模板仓库、也没有 v9：用到了就会报错
    const notTemplates = project({})
    const configured = appProject(undefined, {
      'ruleo.config.ts': `export default { generate: { source: ${JSON.stringify(notTemplates)}, ref: 'v9' } }\n`,
    })
    const web = path.join(configured, 'packages/web')
    const { exitCode, data } = await generateJson(
      web,
      'list',
      '--source',
      path.relative(web, other),
    )
    expect(exitCode).toBe(0)
    expect(data).toMatchObject({
      source: `${other}（工作区，包括未提交的改动）`,
      generators: [{ generator: 'widget', description: '另一个仓库的' }],
    })
  })

  it('没有配置时用项目创建时记下的来源（根目录 package.json 的 ruleo.template），连同它的 ref', async () => {
    const repository = templateRepository()
    commitAll(repository)
    git(repository, 'tag', 'v1')
    const recorded = { name: 'app', layers: ['base'], source: repository, ref: 'v1' }
    const root = appProject(undefined, {
      'package.json': { name: 'root', private: true, ruleo: { template: recorded } },
    })
    const web = path.join(root, 'packages/web')
    const recordedList = await generateJson(web, 'list')
    expect(recordedList.data).toMatchObject({ source: `${repository}#v1` })

    // 配置里写了地址时用配置的，记下的 ref 不跟过去（换一个项目：同一个进程里 ruleo.config.ts 只加载一次）
    const configured = appProject(repository, {
      'package.json': { name: 'root', private: true, ruleo: { template: recorded } },
    })
    const configuredList = await generateJson(path.join(configured, 'packages/web'), 'list')
    expect(configuredList.data).toMatchObject({
      source: `${repository}（工作区，包括未提交的改动，不含 .gitignore 忽略的文件）`,
    })
  })

  it('记下的来源写坏了时报错', async () => {
    const root = appProject(undefined, {
      'package.json': { name: 'root', ruleo: { template: { name: 'app', layers: [], source: 1 } } },
    })
    await expectError(
      root,
      ['list'],
      'GENERATE_PROVENANCE_INVALID',
      `把 ${path.join(root, 'package.json')} 的 ruleo.template.source 改成字符串，或删掉它。`,
    )
  })
})
