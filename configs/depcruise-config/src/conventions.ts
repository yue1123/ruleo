/**
 * 两个预设都有的目录约定：入口文件、接口 mock、测试文件，以及只差参数的两条（查询库、请求库）。规则在 rules/hygiene.ts、rules/mocks.ts 里，
 * 这里把它们合起来讲成给人看的一句话（`describeConfig` 用），路径的写法和 patterns.ts 的正则对应。
 */

import type { Convention, ConventionContext } from './types.ts'

/**
 * 入口文件写成几种扩展名都算：规则认的是 `main.[cm]?[jt]sx?`（patterns.ts 的 `entryFile`），不只是预设默认的那一个。
 * 读的人（`pnpm ruleo info`）可以按项目里实际有哪个文件来写
 */
export function sharedConventions({ sourceDirectory: root }: ConventionContext): Convention[] {
  return [
    {
      paths: [`${root}/main.{ts,tsx,js,jsx}`],
      description:
        '入口文件：从它出发引用不到的文件会被报成没用的代码；只有它能加载 mocks/，而且只能在 import.meta.env.DEV 的判断里动态 import',
      rules: ['no-unused-files', 'mocks-only-dynamic-in-entry'],
    },
    {
      paths: [`${root}/mocks/`],
      description:
        '接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils',
      rules: ['not-to-mocks', 'msw-only-in-mocks', 'mocks-only-to-api-types-utils'],
    },
    {
      paths: ['*.test.*', '*.spec.*', '__tests__/', `${root}/testing/`],
      description: '测试文件：不受分层规则约束，业务代码不能引用它们',
      rules: ['not-to-test'],
    },
  ]
}

/** 查询库只在逻辑层用，和 rules/query.ts 的 `queryRule` 对应 */
export function queryConvention(
  { directories }: ConventionContext,
  { layer, packageName, rule }: { layer: string; packageName: string; rule: string },
): Convention {
  return {
    paths: directories([layer]),
    description: `${packageName} 只在这里用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx`,
    rules: [rule],
  }
}

/**
 * 请求库只能在哪用，和 rules/http-client.ts 的规则对应。`wrappers` 是 api 层以外还能封装请求库的文件；
 * 写了 `httpPackage` 时请求库收进那个包，约定换成包的目录
 */
export function httpClientConvention(
  { directories, httpPackage }: ConventionContext,
  wrappers: readonly string[],
): Convention {
  if (httpPackage === undefined) {
    return {
      paths: [...directories(['api']), ...wrappers],
      description: '请求库（axios、ky 等）只能在这里用，其他地方调用 api 层封装好的请求函数',
      rules: ['http-client-only-in-api'],
    }
  }
  return {
    paths: [`${httpPackage}/`],
    description:
      '请求层的本地包：请求库（axios、ky 等）只能在这个包里用，应用里只有 api 层能引用这个包',
    rules: ['http-client-only-in-api', 'http-package-only-in-api'],
  }
}
