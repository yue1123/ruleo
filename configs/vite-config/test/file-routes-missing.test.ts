/**
 * fileRoutes 开启了，但项目没装 vue-router（或装的是没有 vue-router/vite 的 4.x）。
 * 单独一个文件：要在加载 src/index.ts 之前把 vue-router/vite 换成加载失败的模块。
 */

import { it, vi, expect } from 'vitest'

import { resolveIn, createProject } from './helpers.ts'

/**
 * 代替 vue-router/vite 的模块：读 default 时抛出 Node 加载失败时的错误。
 * 工厂函数里直接抛错会被 Vitest 包一层（错误的 code 就丢了），所以改成读 default 时才抛
 */
function failingModule(message: string, code: string): { default: never } {
  const error = Object.assign(new Error(message), { code })
  return {
    get default(): never {
      throw error
    },
  }
}

it.each([
  ['没装', 'ERR_MODULE_NOT_FOUND', "Cannot find package 'vue-router' imported from x"],
  [
    '4.x',
    'ERR_PACKAGE_PATH_NOT_EXPORTED',
    `Package subpath './vite' is not defined by "exports" in /app/node_modules/vue-router/package.json imported from /app/vite.config.ts`,
  ],
])('%s 时报错，第一行写明怎么改', async (_, code, message) => {
  vi.resetModules()
  vi.doMock('vue-router/vite', () => failingModule(message, code))
  const { conventions } = await import('../src/index.ts')
  await expect(resolveIn(createProject(), conventions({ fileRoutes: true }))).rejects.toThrow(
    /^conventions\(\{ fileRoutes \}\) 需要 vue-router 5：运行 pnpm add vue-router@\^5，或去掉 fileRoutes 选项\n/,
  )
  vi.doUnmock('vue-router/vite')
})

it('vue-router 自己的依赖缺失时，原样抛出原来的错误', async () => {
  vi.resetModules()
  const message =
    "Cannot find package '@vue/compiler-sfc' imported from /app/node_modules/vue-router/dist/unplugin.mjs"
  vi.doMock('vue-router/vite', () => failingModule(message, 'ERR_MODULE_NOT_FOUND'))
  const { conventions } = await import('../src/index.ts')
  await expect(resolveIn(createProject(), conventions({ fileRoutes: true }))).rejects.toThrow(
    message,
  )
  vi.doUnmock('vue-router/vite')
})
