/**
 * 两个预设都有的目录约定：入口文件、接口 mock、测试文件。规则在 rules/hygiene.ts、rules/mocks.ts 里，
 * 这里把它们合起来讲成给人看的一句话（`describeConfig` 用），路径的写法和 patterns.ts 的正则对应。
 */

import type { Convention, ConventionContext } from './types.ts'

/** `entry` 是入口文件名：Vue 的 `main.ts`、React 的 `main.tsx` */
export function sharedConventions(
  { sourceDirectory: root }: ConventionContext,
  { entry }: { entry: string },
): Convention[] {
  return [
    {
      paths: [`${root}/${entry}`],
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
