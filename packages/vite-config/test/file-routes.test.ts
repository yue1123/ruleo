/**
 * fileRoutes：vue-router 的约定式路由插件。插件默认以运行 vite 的目录为根目录（不读 Vite 的 root），
 * 测试里都通过选项传临时项目的 root，否则会把类型文件写进本包。
 */

import path from 'node:path'
import VueRouter from 'vue-router/vite'
import { it, expect, describe } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

import { fakeVue } from './fake-vue.ts'
import { conventions } from '../src/index.ts'
import { buildIn, resolveIn, createProject } from './helpers.ts'

/** 页面：fakeVue 把 .vue 当 JS 加载，所以内容写成 JS */
const PAGE = 'export default {}\n'

const PAGES = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: { paths: { '@/*': ['./src/*'] } },
    include: ['src', 'src/**/*.vue'],
  }),
  'src/main.ts': "import { routes } from 'vue-router/auto-routes'\n\nconsole.log(routes)\n",
  'src/pages/index.vue': PAGE,
  'src/pages/users/index.vue': PAGE,
  'src/pages/users/[id].vue': PAGE,
  'src/pages/users/components/Card.vue': PAGE,
}

/** 生成的路由名：route-map.d.ts 里 RouteNamedMap 的键 */
function routeNames(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  return Array.from(text.matchAll(/^ {4}'([^']+)': RouteRecordInfo</gm), (match) => match[1]!)
}

describe('fileRoutes', () => {
  it('开启：按 src/pages/ 生成路由和 src/route-map.d.ts，components/ 不生成路由', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [fakeVue(), conventions({ fileRoutes: { root } })])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toEqual([
      '/',
      '/users/',
      '/users/[id]',
    ])
  })

  it('自定义：选项浅合并在默认值上，dts 改写生成位置', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [
      fakeVue(),
      conventions({ fileRoutes: { root, dts: 'types/routes.d.ts' } }),
    ])
    expect(existsSync(path.join(root, 'src/route-map.d.ts'))).toBe(false)
    expect(routeNames(path.join(root, 'types/routes.d.ts'))).toContain('/users/[id]')
  })

  it('自定义：写了 exclude 就整个替换默认值，components/ 也会生成路由', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [fakeVue(), conventions({ fileRoutes: { root, exclude: [] } })])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toContain('/users/components/Card')
  })

  it('conventions() 写在 vue() 后面，路由插件也排在 Vue 插件前面（插件自己声明了 enforce: pre）', async () => {
    const root = createProject(PAGES)
    const config = await resolveIn(root, [fakeVue(), conventions({ fileRoutes: { root } })])
    const names = config.plugins.map((plugin) => plugin.name)
    expect(names.indexOf('vue-router')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('vue-router')).toBeLessThan(names.indexOf('vite:vue'))
  })

  it('拦下：开启了 fileRoutes 又手写了 VueRouter()', async () => {
    const root = createProject(PAGES)
    await expect(
      resolveIn(root, [VueRouter({ root }), fakeVue(), conventions({ fileRoutes: { root } })]),
    ).rejects.toThrow(
      '插件 vue-router 已由 conventions({ fileRoutes }) 提供：删掉 plugins 里手写的这个插件，选项写到 conventions({ fileRoutes: { ... } })',
    )
  })

  it('默认关闭', async () => {
    const root = createProject(PAGES)
    const config = await resolveIn(root, [fakeVue(), conventions()])
    expect(config.plugins.map((plugin) => plugin.name)).not.toContain('vue-router')
  })
})
