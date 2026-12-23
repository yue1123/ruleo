/**
 * fileRoutes：vue-router 的约定式路由插件。插件默认以运行 vite 的目录为根目录（不读 Vite 的 root），
 * 测试里都通过选项传临时项目的 root，否则会把类型文件写进本包。
 */

import type { Logger } from 'vite'
import type { EditableTreeNode } from 'vue-router/unplugin'

import path from 'node:path'
import { createLogger } from 'vite'
import VueRouter from 'vue-router/vite'
import { vi, it, expect, describe } from 'vitest'
import { getFileBasedRouteName } from 'vue-router/unplugin'
import { rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import { fakeVue } from './fake-vue.ts'
import { conventions } from '../src/index.ts'
import { buildIn, resolveIn, createProject, createServerIn } from './helpers.ts'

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
  it('开启：按 src/pages/ 生成路由和 src/route-map.d.ts，路由名是大驼峰，components/ 不生成路由', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [fakeVue(), conventions({ fileRoutes: { root } })])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toEqual(['Root', 'Users', 'UsersId'])
  })

  it('有布局的目录：布局叫 XxxParent，目录里的 index 叫 Xxx，不重名', async () => {
    const root = createProject({ ...PAGES, 'src/pages/users.vue': PAGE })
    await buildIn(root, [fakeVue(), conventions({ fileRoutes: { root } })])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toEqual([
      'Root',
      'UsersParent',
      'Users',
      'UsersId',
    ])
  })

  it('拦下：两个页面生成了同一个路由名', async () => {
    const root = createProject({ ...PAGES, 'src/pages/users-id.vue': PAGE })
    await expect(buildIn(root, [fakeVue(), conventions({ fileRoutes: { root } })])).rejects.toThrow(
      "约定式路由有重名的路由：在其中一个页面里用 definePage({ name: '...' }) 另起名字，或者改文件名\nUsersId：src/pages/users-id.vue、src/pages/users/[id].vue",
    )
  })

  it('自定义：写了 getRouteName 就用用户的命名（文档里保留旧名字的写法），重名照样检查', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [
      fakeVue(),
      conventions({ fileRoutes: { root, getRouteName: getFileBasedRouteName } }),
    ])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toEqual([
      '/',
      '/users/',
      '/users/[id]',
    ])

    const duplicated = createProject(PAGES)
    await expect(
      buildIn(duplicated, [
        fakeVue(),
        conventions({ fileRoutes: { root: duplicated, getRouteName: () => 'Same' } }),
      ]),
    ).rejects.toThrow('约定式路由有重名的路由')
  })

  it('自定义：用户的 beforeWriteFiles 照常执行，它改过的名字也检查重名', async () => {
    const renamed = createProject(PAGES)
    await expect(
      buildIn(renamed, [
        fakeVue(),
        conventions({
          fileRoutes: {
            root: renamed,
            beforeWriteFiles(rootRoute) {
              for (const node of rootRoute.traverseDFS())
                if (node.name === 'UsersId') node.name = 'Users'
            },
          },
        }),
      ]),
    ).rejects.toThrow('Users：src/pages/users/[id].vue、src/pages/users/index.vue')
  })

  it('自定义：选项浅合并在默认值上，dts 改写生成位置', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [
      fakeVue(),
      conventions({ fileRoutes: { root, dts: 'types/routes.d.ts' } }),
    ])
    expect(existsSync(path.join(root, 'src/route-map.d.ts'))).toBe(false)
    expect(routeNames(path.join(root, 'types/routes.d.ts'))).toContain('UsersId')
  })

  it('自定义：写了 exclude 就整个替换默认值，components/ 也会生成路由', async () => {
    const root = createProject(PAGES)
    await buildIn(root, [fakeVue(), conventions({ fileRoutes: { root, exclude: [] } })])
    expect(routeNames(path.join(root, 'src/route-map.d.ts'))).toContain('UsersComponentsCard')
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

  // dts: false 时 vue-router 写完路由表后不再重新加载路由表模块，报错要在加载路由表时现查才赶得上
  it.each([
    ['默认', {}],
    ['dts: false', { dts: false }],
  ] as const)(
    'dev 运行中出现重名（%s）：不退出，终端打印，路由表模块在浏览器控制台报错，改好后恢复',
    async (_, extra) => {
      const root = createProject(PAGES)
      const errors: string[] = []
      const logger: Logger = {
        ...createLogger('silent'),
        error: (message) => {
          errors.push(message)
        },
      }
      /** vue-router 读完了内容的页面（文件名）：监听到新增或修改后，它读完文件才调 extendRoute */
      const read: string[] = []
      const fileRoutes = {
        root,
        // vue-router 在 CI 环境变量下默认不监听文件，这里测的就是监听
        watch: true,
        extendRoute(route: EditableTreeNode) {
          read.push(path.basename(route.component ?? ''))
        },
        ...extra,
      }
      const server = await createServerIn(root, [fakeVue(), conventions({ fileRoutes })], {
        customLogger: logger,
        appType: 'custom',
        server: { middlewareMode: true },
      })
      /** 浏览器加载的路由表模块（解析成虚拟模块 \0vue-router/auto-routes）；先作废缓存，和热更新后重新请求一样 */
      const loadRoutes = async (): Promise<string> => {
        const environment = server.environments.client
        const module = await environment.moduleGraph.getModuleByUrl('vue-router/auto-routes')
        if (module) environment.moduleGraph.invalidateModule(module)
        const result = await environment.transformRequest('vue-router/auto-routes')
        return result?.code ?? ''
      }
      const duplicate = path.join(root, 'src/pages/users-id.vue')
      const WAIT = { timeout: 5000, interval: 50 }
      try {
        expect(await loadRoutes()).not.toContain('console.error')
        // vue-router 不告诉外面文件监听什么时候就绪。就绪前写入的文件被当成原来就有的：不算新增，之后重写它也只算修改，进不了路由表。
        // 所以每次试探都写一个新页面，哪个被读到了就是就绪了；试探页面留着不删
        let probes = 0
        await vi.waitFor(() => {
          const isReady = read.some((file) => file.startsWith('probe-'))
          if (!isReady) {
            probes += 1
            writeFileSync(path.join(root, `src/pages/probe-${probes}.vue`), PAGE)
          }
          expect(isReady).toBe(true)
        }, WAIT)

        // 重名的页面只写一次，等 vue-router 读完才往下走（后面要删它）：vue-router 处理新增、修改时读不到文件，
        // 抛出的是没人接的 rejection。反复重写再马上删，最后一次修改它还没读，文件就没了
        writeFileSync(duplicate, PAGE)
        await vi.waitFor(() => {
          expect(read).toContain('users-id.vue')
        }, WAIT)
        await vi.waitFor(() => {
          expect(errors.at(-1)).toMatch(
            /\[ruleo:file-routes] 约定式路由有重名的路由.*\nUsersId：src\/pages\/users-id\.vue、src\/pages\/users\/\[id]\.vue/,
          )
        }, WAIT)
        // 路由表照常生成（页面不会挂掉），末尾多一句报错
        const routes = await loadRoutes()
        expect(routes).toContain("name: 'UsersId'")
        expect(routes).toMatch(
          /console\.error\("\[ruleo:file-routes\] 约定式路由有重名的路由.*UsersId：/,
        )

        rmSync(duplicate)
        await vi.waitFor(async () => {
          expect(await loadRoutes()).not.toContain('console.error')
        }, WAIT)
      } finally {
        await server.close()
      }
    },
  )
})
