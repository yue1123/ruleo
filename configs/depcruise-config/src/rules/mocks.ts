/**
 * 接口 mock（MSW）的规则，与框架无关。`src/mocks/` 不属于任何一层：
 * 开发时由入口文件按 `import.meta.env.DEV` 动态加载，测试时由 test-setup 启动，业务代码看不到它。
 */

import type { RuleContext } from '../types.ts'

import { defineRules } from './define.ts'
import { testFiles, entryFile, mocksDirectory } from '../patterns.ts'

export function mockRules({ root, layers }: RuleContext) {
  const mocks = mocksDirectory(root)
  const tests = testFiles(root)
  return defineRules([
    {
      name: 'not-to-mocks',
      severity: 'error',
      comment:
        "业务代码不能引用 mocks/：mock 数据一旦被业务代码用上，生产环境就会带着假数据。mocks/ 只由入口文件在开发环境动态加载（if (import.meta.env.DEV) { await import('./mocks/browser') }），测试由 test-setup 启动。业务代码需要的数据请从 api/ 请求。",
      from: { path: `^${root}/`, pathNot: [mocks, entryFile(root), tests] },
      to: { path: mocks },
    },
    {
      // not-to-mocks 放行了入口文件，但只该放行动态加载：一条规则写不出「入口且动态」之外都拦下，所以单列一条。
      // 看不出动态 import 外面有没有 import.meta.env.DEV 的判断，这一点由写法约定保证
      name: 'mocks-only-dynamic-in-entry',
      severity: 'error',
      comment:
        "入口文件只能动态加载 mocks/：静态 import（包括 import type）会把 mock 数据和 msw 打进生产包。改成 if (import.meta.env.DEV) { await import('./mocks/browser') }。",
      from: { path: entryFile(root) },
      to: { path: mocks, dynamic: false },
    },
    {
      name: 'msw-only-in-mocks',
      severity: 'error',
      comment:
        'msw 只能在 mocks/ 和测试文件里使用。新的接口 mock 写进 mocks/handlers.ts；某个测试要换一种返回，在测试里用 server.use(...) 覆盖。',
      from: { path: `^${root}/`, pathNot: [mocks, tests] },
      to: { path: '(^|/)node_modules/msw/' },
    },
    {
      name: 'mocks-only-to-api-types-utils',
      severity: 'error',
      comment:
        'mocks/ 只模拟接口，只能引用 api、types、utils。mock 返回的数据要和真实接口一致，按接口数据的类型来写（在 types/ 里；要转换的接口，后端原样的类型在 api/ 里）。',
      from: { path: mocks },
      to: { path: `^${root}/`, pathNot: [mocks, layers(['api', 'types', 'utils'])] },
    },
  ])
}
