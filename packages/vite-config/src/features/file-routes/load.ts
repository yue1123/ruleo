/**
 * 加载 vue-router 的约定式路由插件。vue-router 是可选的 peer 依赖，不放 dependencies：
 * 生成路由的插件和运行时的路由库必须是同一份 vue-router，pnpm 会把 peer 解析到使用方项目装的那个版本。
 */

import type VueRouter from 'vue-router/vite'
import type * as Unplugin from 'vue-router/unplugin'

import { ConventionsError } from '../../shared/errors.ts'

/**
 * 没装 vue-router，或者装的是 4.x（没有 vue-router/vite 这个入口）。
 * 只认 vue-router 本身：它自己的依赖缺失时，报错路径里也有 vue-router，那种错误原样抛出
 */
function isMissingVueRouter(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (typeof message !== 'string') return false
  if (code === 'ERR_MODULE_NOT_FOUND') return message.includes("Cannot find package 'vue-router'")
  return (
    code === 'ERR_PACKAGE_PATH_NOT_EXPORTED' &&
    message.includes("'./vite'") &&
    /vue-router[/\\]package\.json/.test(message)
  )
}

export async function loadVueRouter(): Promise<{
  vueRouter: typeof VueRouter
  getPascalCaseRouteName: typeof Unplugin.getPascalCaseRouteName
}> {
  let vueRouter: typeof VueRouter
  try {
    ;({ default: vueRouter } = await import('vue-router/vite'))
  } catch (error) {
    if (!isMissingVueRouter(error)) throw error
    throw new ConventionsError(
      'conventions({ fileRoutes }) 需要 vue-router 5：运行 pnpm add vue-router@^5，或去掉 fileRoutes 选项',
      [String(error)],
    )
  }
  // 能加载 vue-router/vite 就是 5.x，5.0.0 起就有这个入口
  const { getPascalCaseRouteName } = await import('vue-router/unplugin')
  return { vueRouter, getPascalCaseRouteName }
}
