/**
 * generate 的报错：第一句是改法，code 带 GENERATE_ 前缀。每条都真实运行一次：文字模式看 stderr 的第一行，
 * --json 看 code。模板仓库的错（generators.json、模板文件）在默认的生成器仓库上改一处来造。
 */

import path from 'node:path'
import { symlinkSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { runCli } from '../../src/testing.ts'
import { PAGE, MANIFEST, appProject, expectError, templateRepository } from './helpers.ts'

const VUE_TEMPLATE = 'generators/page/vue/src/pages/__path__.vue.template'

/** 把 generators.page 换成改过的声明 */
function withPage(page: Record<string, unknown>): Record<string, unknown> {
  return { ...MANIFEST, generators: { ...MANIFEST.generators, page } }
}

interface Case {
  name: string
  argv: string[]
  /** 在哪个包里运行，默认 packages/web */
  cwd?: string
  /** 覆盖默认生成器仓库里的文件 */
  repo?: Record<string, Record<string, unknown> | string | undefined>
  /** 在生成器仓库的这个位置放一个符号链接 */
  link?: string
  /** 不写 generate.source */
  noSource?: true
  code: string
  /** stderr 的第一行 */
  message: string
}

const ARGS = ['page', 'users/[id]', '--set', 'api=user']

const CASES: Case[] = [
  // 调用方
  {
    name: '没有配置来源',
    argv: [],
    noSource: true,
    code: 'GENERATE_NO_SOURCE',
    message:
      "在 ruleo.config.ts 里写上 generate: { source: '<模板仓库的 git 地址或本地目录>' }，或运行时加 --source <地址>：还没有配置从哪个模板仓库拉取生成器。",
  },
  {
    name: '拉取失败',
    argv: ['--source', '/nonexistent/templates', '--ref', 'main'],
    code: 'GENERATE_FETCH_FAILED',
    message:
      '拉取模板仓库 /nonexistent/templates 的 main 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote /nonexistent/templates）。',
  },
  {
    name: '生成器名写错',
    argv: ['pgae', 'a'],
    code: 'GENERATE_UNKNOWN_GENERATOR',
    message:
      '把 pgae 换成 page、store、api、package 中的一个：模板仓库的 generators.json 里没有这个生成器，pnpm ruleo generate 列出全部生成器和用法。',
  },
  {
    name: '没写名字：带上这个生成器的用法',
    argv: ['page'],
    code: 'GENERATE_MISSING_NAME',
    message:
      "写上名字：pnpm ruleo generate page 'users/[id]' --set api=<值>，名字是页面路径，相对 src/pages/，不带扩展名。",
  },
  {
    name: '名字里有 ..',
    argv: ['page', 'users/../admin', '--set', 'api=user'],
    code: 'GENERATE_INVALID_NAME',
    message:
      '换一个名字：users/../admin 里不能有 . 或 .. 这样的段。生成器 page 的名字是页面路径，相对 src/pages/，不带扩展名，如 users/[id]。',
  },
  {
    name: '名字是绝对路径',
    argv: ['page', '/users', '--set', 'api=user'],
    code: 'GENERATE_INVALID_NAME',
    message:
      '换一个名字：/users 不能是绝对路径。生成器 page 的名字是页面路径，相对 src/pages/，不带扩展名，如 users/[id]。',
  },
  {
    name: '名字不符合 pattern（对整个名字匹配）',
    argv: ['page', 'Users', '--set', 'api=user'],
    code: 'GENERATE_INVALID_NAME',
    message: String.raw`换一个名字：Users 不符合写法 [a-z0-9/[\]-]+。生成器 page 的名字是页面路径，相对 src/pages/，不带扩展名，如 users/[id]。`,
  },
  {
    name: '--set 没写 =',
    argv: [...ARGS, '--set', 'title'],
    code: 'GENERATE_MALFORMED_SET',
    message: '把 --set title 写成 --set 选项=值：--set 的值要带 =，左边是选项名。',
  },
  {
    name: '--set 没写选项名',
    argv: [...ARGS, '--set', '=x'],
    code: 'GENERATE_MALFORMED_SET',
    message: '把 --set =x 写成 --set 选项=值：--set 的值要带 =，左边是选项名。',
  },
  {
    name: '--set 的选项没有声明过',
    argv: [...ARGS, '--set', 'titel=用户'],
    code: 'GENERATE_UNKNOWN_OPTION',
    message: '把 --set titel=用户 的 titel 换成生成器 page 的选项：title、layout、api。',
  },
  {
    name: '生成器没有选项',
    argv: ['store', 'cart', '--set', 'a=b'],
    code: 'GENERATE_UNKNOWN_OPTION',
    message: '去掉 --set a=b：生成器 store 没有选项。',
  },
  {
    name: '同一个选项写了两次',
    argv: [...ARGS, '--set', 'api=order'],
    code: 'GENERATE_DUPLICATE_OPTION',
    message: '去掉多写的 --set api=…：同一个选项只能写一次。',
  },
  {
    name: '值不在 choices 里',
    argv: [...ARGS, '--set', 'layout=wide'],
    code: 'GENERATE_INVALID_CHOICE',
    message:
      '把 --set layout=wide 的值改成 default、blank 中的一个：生成器 page 的 layout 只接受这几个值。',
  },
  {
    name: '缺了必填的选项',
    argv: ['page', 'users/[id]'],
    code: 'GENERATE_MISSING_OPTION',
    message: '加上 --set api=<值>（用到的接口模块）：生成器 page 的 api 是必填的。',
  },
  {
    name: '必填的选项写成空的',
    argv: ['page', 'users/[id]', '--set', 'api= '],
    code: 'GENERATE_MISSING_OPTION',
    message: '加上 --set api=<值>（用到的接口模块）：生成器 page 的 api 是必填的，不能是空的。',
  },
  {
    name: '写到仓库根目录的生成器又写了 --package',
    argv: ['package', 'utils', '--package', '@x/web'],
    code: 'GENERATE_PACKAGE_UNUSED',
    message: '去掉 --package @x/web：生成器 package 写到仓库根目录，不选包。',
  },
  {
    name: 'monorepo 的根目录不是应用时要写 --package，不悄悄写到根目录',
    argv: ['api', 'user'],
    cwd: '.',
    code: 'GENERATE_NO_PACKAGE',
    message:
      '加上 --package <包名或目录>，或到包的目录里运行：当前目录不属于任何子包，根目录的 dependencies / peerDependencies 里也认不出框架，不像是应用。确实要写到根目录时用 --package .。',
  },
  {
    name: '渲染出的路径只差大小写',
    argv: ['api', 'user'],
    repo: { 'generators/api/src/api/User.ts': '' },
    code: 'GENERATE_INVALID_PATH',
    message:
      '换一个名字或 --set 的值，或在模板仓库里改文件名：packages/web/src/api/user.ts（generators/api/src/api/__name__.ts.template）和 packages/web/src/api/User.ts（generators/api/src/api/User.ts）只差大小写，在不区分大小写的文件系统上会互相覆盖，把其中一个改名。',
  },
  {
    name: '--set 的值让路径跑到基准目录外面',
    argv: ['doc', 'a', '--set', 'folder=..'],
    repo: {
      'generators.json': {
        ...MANIFEST,
        generators: {
          doc: {
            description: '文档',
            name: { description: '名字', example: 'a' },
            options: { folder: { description: '放在哪个目录', default: 'docs' } },
            files: 'generators/doc',
          },
        },
      },
      'generators/doc/__folder__/__name__.md': '# <%= name %>\n',
    },
    code: 'GENERATE_INVALID_PATH',
    message:
      '换一个名字或 --set 的值：模板 generators/doc/__folder__/__name__.md 渲染出的路径 ../a.md 里不能有 . 或 .. 这样的段，写不进基准目录。',
  },
  {
    name: '--package 写的包不存在',
    argv: [...ARGS, '--package', 'nope'],
    code: 'GENERATE_UNKNOWN_PACKAGE',
    message:
      '把 --package nope 换成仓库里的包名或相对根目录的目录：没有这个包，pnpm ruleo info 列出所有包。',
  },
  {
    name: '认不出目标包的框架',
    argv: ARGS,
    cwd: 'packages/lib',
    code: 'GENERATE_NO_FRAMEWORK',
    message:
      '用 --package 换一个 vue、react 的包：生成器 page 按包的框架选版本（有 vue、react），但 @x/lib 的 dependencies / peerDependencies 里认不出框架（没有 vue 和 react，或两个都有）。',
  },
  {
    name: '生成器没有这个框架的版本',
    argv: ['store', 'cart'],
    cwd: 'packages/admin',
    code: 'GENERATE_FRAMEWORK_UNSUPPORTED',
    message:
      '用 --package 换一个 vue 的包，或在模板仓库里给生成器 store 加上 react 版本：@x/admin 用的是 react，这个生成器只有 vue 版本。',
  },

  // 模板仓库：模板文件
  {
    name: '模板里用了没定义的变量',
    argv: ARGS,
    repo: { [VUE_TEMPLATE]: '<h1>\n<%= titel %></h1>\n' },
    code: 'GENERATE_TEMPLATE_INVALID',
    message: `在模板仓库里改 ${VUE_TEMPLATE} 第 2 行的 <%= titel %>：没有 titel 这个变量，能用的有 path、name、directory、title、layout、api。`,
  },
  {
    name: '文件名里用了没定义的变量',
    argv: ARGS,
    repo: { 'generators/page/vue/src/__titel__.ts': '' },
    code: 'GENERATE_TEMPLATE_INVALID',
    message:
      '在模板仓库里改 generators/page/vue/src/__titel__.ts 的文件名里的 __titel__：没有 titel 这个变量，能用的有 path、name、directory、title、layout、api。',
  },
  {
    name: '不认识的变换',
    argv: ARGS,
    repo: { [VUE_TEMPLATE]: '<%= name.upper %>\n' },
    code: 'GENERATE_TEMPLATE_INVALID',
    message: `在模板仓库里改 ${VUE_TEMPLATE} 第 1 行的 <%= name.upper %>：没有 .upper 这个变换，能用的有 .pascal、.camel、.kebab、.constant。`,
  },
  {
    name: '模板里写了逻辑',
    argv: ARGS,
    repo: { [VUE_TEMPLATE]: '<% if (title) { %><h1><%= title %></h1><% } %>\n' },
    code: 'GENERATE_TEMPLATE_INVALID',
    message: `在模板仓库里把 ${VUE_TEMPLATE} 第 1 行的 <% if (title) { %> 改成 <%= 变量 %>：模板只认这一种写法，不支持逻辑。`,
  },

  {
    name: '模板目录里有符号链接',
    argv: ['api', 'user'],
    link: 'generators/api/src/link.ts',
    code: 'GENERATE_TEMPLATE_INVALID',
    message:
      '在模板仓库里修正 generators/api/：生成器 api 里的 src/link.ts 是符号链接，生成项目时不会复制符号链接，换成普通文件。',
  },

  // 模板仓库：generators.json
  {
    name: '没有 generators.json',
    argv: [],
    repo: { 'generators.json': undefined },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '检查 generate.source / --source 是不是指向模板仓库，或在模板仓库的根目录加上 generators.json：模板仓库根目录没有这个文件。',
  },
  {
    name: 'schemaVersion 比 CLI 新',
    argv: [],
    repo: { 'generators.json': { ...MANIFEST, schemaVersion: 2 } },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '升级 @ruleo/cli 后再运行：模板仓库的 generators.json 是第 2 版格式，这个 CLI 只认识第 1 版。',
  },
  {
    name: '顶层多余的键',
    argv: [],
    repo: { 'generators.json': { ...MANIFEST, templates: {} } },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里去掉 generators.json 里的 templates：这里只能写 schemaVersion、generators。',
  },
  {
    name: '生成器里多余的键',
    argv: [],
    repo: { 'generators.json': withPage({ ...PAGE, option: {} }) },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里去掉 generators.json 的 generators.page 里的 option：这里只能写 description、name、options、files、frameworks、base。',
  },
  {
    name: '模板目录不存在',
    argv: [],
    repo: {
      'generators.json': withPage({ ...PAGE, frameworks: { vue: 'generators/missing' } }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里建上 generators/missing/ 目录，或改 generators.json 的 generators.page.frameworks.vue：模板仓库里没有这个目录。',
  },
  {
    name: 'files 和 frameworks 都写了',
    argv: [],
    repo: { 'generators.json': withPage({ ...PAGE, files: 'generators/api' }) },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里给 generators.json 的 generators.page 写 files 和 frameworks 中的一个：files 是不分框架的模板目录，frameworks 是每个框架一个目录。',
  },
  {
    name: '写到仓库根目录的生成器分了框架',
    argv: [],
    repo: { 'generators.json': withPage({ ...PAGE, base: 'root' }) },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里把 generators.json 的 generators.page 的 frameworks 换成 files，或去掉 "base": "root"：写到仓库根目录的生成器没有框架可选。',
  },
  {
    name: '不认识的框架',
    argv: [],
    repo: {
      'generators.json': withPage({ ...PAGE, frameworks: { svelte: 'generators/page/vue' } }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里把 generators.json 的 generators.page.frameworks.svelte 改成 vue 或 react：ruleo 只认得出这两个框架。',
  },
  {
    name: 'example 不符合自己的 pattern',
    argv: [],
    repo: {
      'generators.json': withPage({ ...PAGE, name: { ...PAGE.name, example: 'Users' } }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message: String.raw`在模板仓库里改 generators.json 的 generators.page.name.example：Users 不符合写法 [a-z0-9/[\]-]+，照着它写的名字会被拒绝。`,
  },
  {
    name: 'default 不在 choices 里',
    argv: [],
    repo: {
      'generators.json': withPage({
        ...PAGE,
        options: { layout: { description: '布局', choices: ['a', 'b'], default: 'c' } },
      }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里把 generators.json 的 generators.page.options.layout.default 改成 choices 里的值（a、b），或去掉 default。',
  },
  {
    name: '有 choices，default 和 required 都没写',
    argv: [],
    repo: {
      'generators.json': withPage({
        ...PAGE,
        options: { layout: { description: '布局', choices: ['a', 'b'] } },
      }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里给 generators.json 的 generators.page.options.layout 加上 default 或 "required": true：有 choices 时两个都没写，不写 --set 就会得到 choices 以外的空值。',
  },
  {
    name: '必填的选项又写了默认值',
    argv: [],
    repo: {
      'generators.json': withPage({
        ...PAGE,
        options: { api: { description: '接口', required: true, default: 'user' } },
      }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里去掉 generators.json 的 generators.page.options.api 的 default 或 required：必填的选项用不到默认值。',
  },
  {
    name: '选项和内置变量重名',
    argv: [],
    repo: {
      'generators.json': withPage({ ...PAGE, options: { name: { description: '名字' } } }),
    },
    code: 'GENERATE_MANIFEST_INVALID',
    message:
      '在模板仓库里给 generators.json 的 generators.page.options 的 name 换个名字：path、name、directory 是内置的变量（整个名字、名字的最后一段、去掉最后一段的部分）。',
  },
]

describe('报错：第一句是改法', () => {
  it.each(CASES)(
    '$name',
    async ({ argv, cwd = 'packages/web', repo, link, noSource, code, message }) => {
      const repository = templateRepository(repo)
      if (link !== undefined) symlinkSync('nowhere', path.join(repository, link))
      const source = noSource === true ? undefined : repository
      const directory = path.join(appProject(source), cwd)
      await expectError(directory, argv, code, message)
    },
  )

  it('没写名字的报错里带上这个生成器的完整用法', async () => {
    const directory = path.join(appProject(templateRepository()), 'packages/web')
    const { stderr } = await runCli(['generate', 'page'], { cwd: directory })
    expect(stderr).toContain(
      '\n\n  page  新建一个页面（约定式路由）\n    用法  pnpm ruleo generate page',
    )
    expect(stderr).toContain('--set layout=default|blank  布局（默认 default）')
  })
})
