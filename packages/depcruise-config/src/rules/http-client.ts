import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { inactiveRule } from './define.ts'
import { escapeRegExp } from '../patterns.ts'

/** 请求库：只能在 api 层和封装请求客户端的文件里引用；设置了 `httpPackage` 时只能在请求包里引用 */
export const HTTP_CLIENTS = ['axios', 'ofetch', 'ky', 'redaxios', 'wretch', 'up-fetch', 'alova']

const HTTP_CLIENT_PATH = `(^|/)node_modules/(${HTTP_CLIENTS.map((name) => escapeRegExp(name)).join('|')})/`

/**
 * 请求库只能在 api 层使用，请求统一经过 api 层（接口地址、错误处理、DTO 转换都只有一处）。
 * `allowedFiles` 是另外允许引用请求库的文件（正则，如 `^src/utils/http`），用来封装请求客户端。
 *
 * 设置了 `httpPackage`（请求封装是本地 workspace 包）时，封装都在包里：应用代码（源码目录）一律不能直接引用请求库，
 * 包里的文件不在源码目录下，不受限制
 */
export function httpClientRule(
  { root, layers, httpPackage }: RuleContext,
  {
    apiLayer,
    allowedFiles,
    places,
  }: { apiLayer: string; allowedFiles: readonly string[]; places: string },
): NamedRule & { name: 'http-client-only-in-api' } {
  const clients = HTTP_CLIENTS.join('、')
  return {
    name: 'http-client-only-in-api',
    severity: 'error',
    comment: httpPackage
      ? `请求库（${clients}）只能在请求包 ${httpPackage.directory}/ 里使用，应用代码不能直接引用。发请求用 api/ 里由请求包创建的实例（如 http.get('users').json()）；请求包缺少的机制（如上传进度、新的错误处理）加到 ${httpPackage.directory}/ 里。`
      : `请求库（${clients}）只能在 ${places} 里使用。其他地方请调用 api 层封装好的请求函数。`,
    from: httpPackage
      ? { path: `^${root}/` }
      : { path: `^${root}/`, pathNot: [layers([apiLayer]), ...allowedFiles] },
    // 只引用类型（如 AxiosError）不算发请求
    to: { path: HTTP_CLIENT_PATH, dependencyTypesNot: ['type-only'] },
  }
}

/**
 * 应用里只有 api 层能引用请求包（`httpPackage`）：请求的配置（地址前缀、token、解包）只在 api 层出现一次，
 * 其他层要用的（判断错误、重试判断）由 api 层导出。请求包经 workspace 的符号链接解析到包的真实目录，
 * 不在 node_modules 下，所以按目录匹配；前提是没有打开 `preserveSymlinks`（打开后解析到 node_modules/<包名>/，匹配不上）。
 * 没设置 `httpPackage` 时不生效
 */
export function httpPackageRule(
  { root, layers, httpPackage }: RuleContext,
  { apiLayer, places }: { apiLayer: string; places: string },
): NamedRule & { name: 'http-package-only-in-api' } {
  const directory = httpPackage?.directory ?? 'packages/http'
  const rule = {
    name: 'http-package-only-in-api' as const,
    severity: 'error' as const,
    comment: `请求包 ${directory}/ 只能在 ${places} 里引用：接口函数写在 api/ 里，用 api/ 里创建好的请求实例发请求，其他层调用这些接口函数（组件经 composables / hooks 拿数据）。其他层要用的请求相关的东西（如判断错误的 isRequestError、TanStack Query 的重试判断）由 api/ 里创建实例的文件导出。只引用类型（import type）不受限制。`,
    from: { path: `^${root}/`, pathNot: layers([apiLayer]) },
    to: {
      path: httpPackage?.pattern ?? `^${escapeRegExp(directory)}/`,
      dependencyTypesNot: ['type-only' as const],
    },
  }
  return httpPackage ? rule : inactiveRule(rule)
}
