/**
 * 约定式路由：vue-router 5 自带的插件（vue-router/vite），补上和页面约定一致的默认值，再检查路由名重名。
 * 用户的选项浅合并在默认值上（写了 exclude 就整个替换默认的 exclude）；路由名默认用大驼峰，写了 getRouteName 就用用户的。
 *
 * 重名检查排在用户的 beforeWriteFiles 后面，它改过的名字也查得到。build 和 dev 启动时直接抛出；
 * dev 运行中抛出会让 dev server 退出，所以只在终端打印，并在浏览器加载路由表时现查一次，有重名就在模块末尾加一句 console.error。
 * 为什么不用错误浮层，见 docs/design/decisions/vite-config.md 的 2026-12-10 修订
 *
 * 跑测试时不改写类型文件，只检查它有没有过期，见 `check.ts`
 */

import type { Plugin, ViteDevServer } from 'vite'
import type { EditableTreeNode } from 'vue-router/unplugin'

import type { FileRoutesOptions } from './options.ts'
import type { OwnedPlugins } from '../../shared/third-party.ts'

import { loadVueRouter } from './load.ts'
import { checkRouteTypes } from './check.ts'
import { duplicateRouteNames } from './names.ts'
import { isLoadedByVitest } from '../../shared/files.ts'
import { loadThirdParty } from '../../shared/third-party.ts'
import { PLUGIN_NAME, AUTO_ROUTES_ID, FILE_ROUTES_DEFAULTS } from './options.ts'

export type { FileRoutesOptions } from './options.ts'

export function fileRoutesPlugin(
  options: FileRoutesOptions,
  owned: OwnedPlugins,
): Promise<Plugin[]> {
  const root = options.root ?? process.cwd()
  const { beforeWriteFiles, dts = FILE_ROUTES_DEFAULTS.dts } = options
  const check = isLoadedByVitest() ? checkRouteTypes(root, dts, options) : undefined
  let server: ViteDevServer | undefined
  // vue-router 的路由树只建一次，增删页面都改在它上面；先改树再重新加载路由表，所以 transform 时现查拿到的就是最新的
  let tree: EditableTreeNode | undefined

  return loadThirdParty('fileRoutes', owned, async () => {
    const { vueRouter, getPascalCaseRouteName } = await loadVueRouter()
    const routes = vueRouter({
      ...FILE_ROUTES_DEFAULTS,
      getRouteName: getPascalCaseRouteName,
      ...options,
      dts: check ? check.dts : dts,
      async beforeWriteFiles(rootRoute) {
        await beforeWriteFiles?.(rootRoute)
        tree = rootRoute
        const error = duplicateRouteNames(rootRoute, root)
        if (error === undefined) return
        if (server === undefined) throw error
        server.config.logger.error(`[${PLUGIN_NAME}] ${error.message}`, { timestamp: true })
      },
    })
    const reporter: Plugin = {
      name: PLUGIN_NAME,
      apply: 'serve',
      configureServer(developmentServer) {
        server = developmentServer
      },
      transform: {
        filter: { id: AUTO_ROUTES_ID },
        handler(code) {
          const error = tree && duplicateRouteNames(tree, root)
          if (error === undefined) return
          return `${code}\nconsole.error(${JSON.stringify(`[${PLUGIN_NAME}] ${error.message}`)})\n`
        },
      },
    }
    return [routes, reporter, check?.plugin]
  })
}
