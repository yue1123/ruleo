/**
 * ruleo.config.ts 的 generate.names：项目给生成器的名字加的规则，叠加在模板仓库的 pattern 上（两边都要符合）。
 * 默认的生成器仓库里 page 的 pattern 是 [a-z0-9/[\]-]+、例子是 users/[id]；真实运行，期望照规则手写。
 * names 写错形状（内核校验）的用例在 cli.test.ts 的报错表里。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { runCli } from '../../src/testing.ts'
import {
  PAGE,
  MANIFEST,
  readFile,
  appProject,
  expectError,
  generateJson,
  templateRepository,
} from './helpers.ts'

/** 模板的例子 users/[id] 符合它 */
const TWO_SEGMENTS = {
  pattern: String.raw`[a-z0-9-]+/[a-z0-9[\]-]+`,
  description: '模块目录/页面，正好两段',
}
/** 模板的例子 users/[id] 不符合它 */
const ONE_SEGMENT = { pattern: '[a-z0-9-]+', description: '一段，不带参数' }

/** 写了这些名字规则的项目里 packages/web（Vue）的目录 */
function webWith(names: Record<string, unknown>): string {
  return path.join(appProject(templateRepository(), {}, names), 'packages/web')
}

/** packages/web 所在的仓库根目录 */
function rootOf(web: string): string {
  return path.resolve(web, '../..')
}

describe('叠加在模板仓库的规则上：名字两边都要符合', () => {
  it('两边都符合：照常生成', async () => {
    const web = webWith({ page: TWO_SEGMENTS })
    const { exitCode, data } = await generateJson(web, 'page', 'orders/[id]', '--set', 'api=user')
    expect(exitCode).toBe(0)
    expect(data).toMatchObject({
      files: [
        { path: 'packages/web/src/pages/orders/[id].test.ts', status: 'create' },
        { path: 'packages/web/src/pages/orders/[id].vue', status: 'create' },
      ],
    })
    expect(readFile(rootOf(web), 'packages/web/src/pages/orders/[id].vue')).toBeDefined()
  })

  it('只符合模板的规则：报项目的规则，写明它在 ruleo.config.ts 的哪里', async () => {
    await expectError(
      webWith({ page: TWO_SEGMENTS }),
      ['page', 'profile', '--set', 'api=user'],
      'GENERATE_INVALID_NAME',
      String.raw`换一个名字：profile 不符合项目的规则（模块目录/页面，正好两段，[a-z0-9-]+/[a-z0-9[\]-]+，写在 ruleo.config.ts 的 generate.names.page）。生成器 page 的名字是页面路径，相对 src/pages/，不带扩展名，如 users/[id]。`,
    )
  })

  it('不符合模板的规则：先报模板的规则，项目的规则放宽不了它', async () => {
    // Users/List 和模板的例子 users/[id] 都符合项目的 pattern，但模板的 pattern 不允许大写
    await expectError(
      webWith({ page: { pattern: String.raw`[A-Za-z]+/[A-Za-z[\]]+`, description: '两段' } }),
      ['page', 'Users/List', '--set', 'api=user'],
      'GENERATE_INVALID_NAME',
      String.raw`换一个名字：Users/List 不符合写法 [a-z0-9/[\]-]+。生成器 page 的名字是页面路径，相对 src/pages/，不带扩展名，如 users/[id]。`,
    )
  })

  it('只对写了规则的生成器生效', async () => {
    // store 的例子 cart 符合这条规则
    const web = webWith({ store: { pattern: '[a-z]+', description: '只有小写字母' } })
    const api = await generateJson(web, 'api', 'user-profile')
    expect(api.exitCode).toBe(0)
    expect(readFile(rootOf(web), 'packages/web/src/api/user-profile.ts')).toBeDefined()
    const store = await generateJson(web, 'store', 'user-profile')
    expect({ exitCode: store.exitCode, code: store.error?.code }).toEqual({
      exitCode: 2,
      code: 'GENERATE_INVALID_NAME',
    })
  })
})

describe('例子', () => {
  it('模板的例子不符合项目的规则、项目又没写 example：列表和生成都报错', async () => {
    const web = webWith({ page: ONE_SEGMENT })
    const message =
      '在 ruleo.config.ts 的 generate.names.page 里加上 example：模板给的例子 users/[id] 不符合这条规则（一段，不带参数），agent 照着例子写会报错。'
    await expectError(web, [], 'GENERATE_CONFIG_INVALID', message)
    await expectError(
      web,
      ['page', 'orders', '--set', 'api=user'],
      'GENERATE_CONFIG_INVALID',
      message,
    )
  })

  it('写了 example：用法、--json 和没写名字的报错里都是项目的例子', async () => {
    const web = webWith({ page: { ...ONE_SEGMENT, example: 'orders' } })
    const { stdout } = await runCli(['generate'], { cwd: web })
    expect(stdout).toContain('    用法  pnpm ruleo generate page orders --set api=<值>\n')

    const { data } = await generateJson(web)
    const generators = (data as { generators: { generator: string; name: unknown }[] }).generators
    expect(generators[0]).toEqual({
      generator: 'page',
      base: 'package',
      ...PAGE,
      name: { ...PAGE.name, example: 'orders', project: ONE_SEGMENT },
    })

    const missing = await runCli(['generate', 'page'], { cwd: web })
    expect(missing.stderr.split('\n', 1)[0]).toBe(
      '写上名字：pnpm ruleo generate page orders --set api=<值>，名字是页面路径，相对 src/pages/，不带扩展名。',
    )
  })

  it.each([
    {
      name: '不符合相对路径的写法',
      rule: { pattern: '.+', description: '随便', example: 'a/../b' },
      problem: '里不能有 . 或 .. 这样的段',
    },
    {
      name: '不符合模板的规则',
      rule: { pattern: '[A-Za-z]+', description: '字母', example: 'Orders' },
      problem: String.raw`不符合写法 [a-z0-9/[\]-]+`,
    },
    {
      name: '不符合项目自己的规则',
      rule: { ...ONE_SEGMENT, example: 'orders/list' },
      problem:
        '不符合项目的规则（一段，不带参数，[a-z0-9-]+，写在 ruleo.config.ts 的 generate.names.page）',
    },
  ])('项目的 example $name：报错', async ({ rule, problem }) => {
    await expectError(
      webWith({ page: rule }),
      [],
      'GENERATE_CONFIG_INVALID',
      `改 ruleo.config.ts 的 generate.names.page.example：${rule.example} ${problem}，照着它写的名字会被拒绝。`,
    )
  })
})

it('names 里写了模板仓库里没有的生成器：列表和生成都报错', async () => {
  const web = webWith({ pgae: TWO_SEGMENTS })
  const message =
    '把 ruleo.config.ts 的 generate.names.pgae 换成 page、store、api、package 中的一个：模板仓库里没有这个生成器。'
  await expectError(web, [], 'GENERATE_CONFIG_INVALID', message)
  await expectError(web, ['api', 'user-profile'], 'GENERATE_CONFIG_INVALID', message)
})

it('临时换了 --source：新仓库里没有的生成器的规则不生效，只提醒；有的照样生效', async () => {
  const other = templateRepository({
    'generators.json': {
      schemaVersion: 1,
      generators: {
        store: { ...MANIFEST.generators.api, name: { description: '名', example: 'a' } },
      },
    },
  })
  const web = webWith({
    page: TWO_SEGMENTS,
    store: { pattern: '[a-z]+', description: '只有小写字母' },
  })
  const { exitCode, stdout, stderr } = await runCli(['generate', '--source', other], { cwd: web })
  expect(exitCode).toBe(0)
  expect(stdout).toContain('    项目  只有小写字母（ruleo.config.ts）')
  expect(stderr).toContain(
    'ruleo.config.ts 的 generate.names.page 这次不生效：--source 指定的模板仓库里没有这个生成器。',
  )
  const strict = await generateJson(web, 'store', 'A1', '--source', other)
  expect(strict.error?.code).toBe('GENERATE_INVALID_NAME')
})

describe('列表', () => {
  it('文字：名字下面一行是项目加的规则，标明来自 ruleo.config.ts', async () => {
    const { stdout } = await runCli(['generate'], { cwd: webWith({ page: TWO_SEGMENTS }) })
    expect(stdout).toContain(
      [
        "    用法  pnpm ruleo generate page 'users/[id]' --set api=<值>",
        '    名字  页面路径，相对 src/pages/，不带扩展名',
        '    项目  模块目录/页面，正好两段（ruleo.config.ts）',
        '    写到  目标包的目录，按包的框架选 vue、react 版本',
      ].join('\n'),
    )
    // 没写规则的生成器没有这一行
    expect(stdout).toContain('    名字  store 名\n    写到  ')
  })

  it('--json：name.project 原样是项目的规则，例子还是模板的；没写规则的生成器不变', async () => {
    const { data } = await generateJson(webWith({ page: TWO_SEGMENTS }))
    const { generators } = data as { generators: unknown[] }
    expect(generators.slice(0, 2)).toEqual([
      {
        generator: 'page',
        base: 'package',
        ...PAGE,
        name: { ...PAGE.name, project: TWO_SEGMENTS },
      },
      { generator: 'store', base: 'package', options: {}, ...MANIFEST.generators.store },
    ])
  })
})
