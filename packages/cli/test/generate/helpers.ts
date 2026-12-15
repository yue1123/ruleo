/**
 * generate 的用例共用：在临时目录里写一个生成器仓库（模板仓库里 generators.json 和模板目录那部分），
 * 再建一个用它的 pnpm 工作区。拉取走真实的 @ruleo/create fetchSource，不 mock。
 */

import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

import { API, project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'

/** 值是对象时写成 JSON */
type Files = Record<string, Record<string, unknown> | string>

function write(files: Files): string {
  return project(
    Object.fromEntries(
      Object.entries(files).map(([file, content]) => [
        file,
        typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`,
      ]),
    ),
  )
}

export const PAGE = {
  description: '新建一个页面（约定式路由）',
  name: {
    description: '页面路径，相对 src/pages/，不带扩展名',
    example: 'users/[id]',
    pattern: String.raw`[a-z0-9/[\]-]+`,
  },
  options: {
    title: { description: '页面标题', default: '' },
    layout: { description: '布局', choices: ['default', 'blank'], default: 'default' },
    api: { description: '用到的接口模块', required: true },
  },
  frameworks: { vue: 'generators/page/vue', react: 'generators/page/react' },
}

export const MANIFEST = {
  schemaVersion: 1,
  generators: {
    page: PAGE,
    store: {
      description: '新建一个 store',
      name: { description: 'store 名', example: 'cart' },
      frameworks: { vue: 'generators/store/vue' },
    },
    api: {
      description: '新建一个接口模块',
      name: { description: '模块名', example: 'user-profile' },
      files: 'generators/api',
    },
    package: {
      description: '新建一个包',
      name: { description: '包的目录名', example: 'utils' },
      base: 'root',
      files: 'generators/package',
    },
  },
}

/** 模板文件：带 .template 的、不带的（store）、没有结尾换行的、空文件都有 */
const TEMPLATES: Files = {
  'generators/page/vue/src/pages/__path__.vue.template': `<script setup lang="ts">
import { use<%= api.pascal %>Query } from '@/api/<%= api.kebab %>'
</script>

<template>
  <Layout name="<%= layout %>" title="<%= title %>"><<%= name.pascal %>Page /></Layout>
</template>
`,
  'generators/page/vue/src/pages/__path__.test.ts.template': '// <%= path %> 的测试',
  'generators/page/react/src/pages/__path__.tsx.template':
    'export function <%= name.pascal %>Page() {\n  return <%=api.constant%>\n}\n',
  'generators/store/vue/src/stores/__name__.ts':
    "export const use<%= name.pascal %>Store = defineStore('<%= name.camel %>', {})\n",
  'generators/api/src/api/__name__.ts.template':
    "export const <%= name.camel %>Url = '/<%= path %>'\n",
  'generators/package/packages/__name__/package.json.template':
    '{ "name": "@x/<%= name.kebab %>" }\n',
  'generators/package/packages/__name__/src/index.ts': '',
}

/** 生成器仓库：默认是上面的清单和模板，`files` 覆盖或增加（值为 undefined 时去掉） */
export function templateRepository(files: Record<string, Files[string] | undefined> = {}): string {
  const merged = { 'generators.json': MANIFEST, ...TEMPLATES, ...files }
  return write(
    Object.fromEntries(
      Object.entries(merged).flatMap(([file, content]) =>
        content === undefined ? [] : [[file, content]],
      ),
    ),
  )
}

/**
 * 用这个生成器仓库的项目：web 是 Vue，admin 是 React，lib 认不出框架。
 * names 写进 ruleo.config.ts 的 generate.names（项目给生成器的名字加的规则）
 */
export function appProject(
  source: string | undefined,
  extra: Files = {},
  names?: Record<string, unknown>,
): string {
  const generate =
    source === undefined
      ? ''
      : `generate: ${JSON.stringify({ source, ...(names !== undefined && { names }) })}`
  return write({
    'package.json': { name: 'root', private: true },
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'packages/web/package.json': { name: '@x/web', dependencies: { vue: '^3.5.0' } },
    'packages/admin/package.json': { name: '@x/admin', dependencies: { react: '^19.0.0' } },
    'packages/lib/package.json': { name: '@x/lib' },
    'ruleo.config.ts': `import { defineConfig } from '${API}'\n\nexport default defineConfig({ ${generate} })\n`,
    ...extra,
  })
}

interface JsonItem {
  ok: boolean
  data?: unknown
  issues?: { message: string; file?: string }[]
  error?: { code: string; message: string }
}

/** `pnpm ruleo generate --json …`：这一项的结果；命令报错时 error 里是 code 和报错 */
export async function generateJson(
  cwd: string,
  ...argv: string[]
): Promise<JsonItem & { exitCode: number }> {
  const { exitCode, stdout } = await runCli(['generate', '--json', ...argv], { cwd })
  const output = JSON.parse(stdout) as JsonItem & { items?: JsonItem[] }
  return { exitCode, ...(output.items?.[0] ?? output) }
}

/** 文件内容；不存在时是 undefined */
export function readFile(root: string, file: string): string | undefined {
  const absolute = path.join(root, file)
  return existsSync(absolute) ? readFileSync(absolute, 'utf8') : undefined
}
