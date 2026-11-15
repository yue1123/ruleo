import type { NamedRule } from './define.ts'
import type { RuleContext } from '../types.ts'

import { escapeRegExp } from '../patterns.ts'

/** 请求库：只能在 api 层和封装请求客户端的文件里引用 */
export const HTTP_CLIENTS = ['axios', 'ofetch', 'ky', 'redaxios', 'wretch', 'up-fetch', 'alova']

/**
 * 请求库只能在 api 层使用，请求统一经过 api 层（接口地址、错误处理、DTO 转换都只有一处）。
 * `allowedFiles` 是另外允许引用请求库的文件（正则，如 `^src/utils/http`），用来封装请求客户端
 */
export function httpClientRule(
  { root, layers }: RuleContext,
  {
    apiLayer,
    allowedFiles,
    places,
  }: { apiLayer: string; allowedFiles: readonly string[]; places: string },
): NamedRule & { name: 'http-client-only-in-api' } {
  return {
    name: 'http-client-only-in-api',
    severity: 'error',
    comment: `请求库（${HTTP_CLIENTS.join('、')}）只能在 ${places} 里使用。其他地方请调用 api 层封装好的请求函数。`,
    from: { path: `^${root}/`, pathNot: [layers([apiLayer]), ...allowedFiles] },
    to: {
      path: `(^|/)node_modules/(${HTTP_CLIENTS.map((name) => escapeRegExp(name)).join('|')})/`,
      // 只引用类型（如 AxiosError）不算发请求
      dependencyTypesNot: ['type-only'],
    },
  }
}
