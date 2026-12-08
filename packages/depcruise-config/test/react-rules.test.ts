/**
 * React 预设里分层以外的约束（frameworks/react.ts 的 reactRules）：每条至少一个「拦下」和一个「放行」。
 */

import { it, expect, describe } from 'vitest'

import {
  MODULE,
  cruise,
  packages,
  importValue,
  HTTP_PACKAGE,
  HTTP_PACKAGE_LINK,
} from './helpers.ts'

const react = { framework: 'react' } as const

/** .tsx 组件：引用一个模块再导出 */
function component(specifier?: string): string {
  return specifier === undefined
    ? 'export const Component = () => null\n'
    : `import { value } from '${specifier}'\n\nexport const Component = () => value\n`
}

describe('pages-not-to-other-pages：页面之间不互相引用', () => {
  it.each([
    ['pages/Home.tsx', 'pages/About.tsx'],
    ['pages/Home.tsx', 'pages/HomeHeader.tsx'],
    ['pages/order/List.tsx', 'pages/user/Detail.tsx'],
  ])('%s → %s', (from, to) => {
    const violations = cruise(
      { [`src/${to}`]: MODULE, [`src/${from}`]: component(`@/${to.replace(/\.tsx$/, '')}`) },
      react,
    )
    expect(violations).toEqual([`src/${from} -> src/${to} (pages-not-to-other-pages)`])
  })

  it.each([
    ['pages/Home.tsx', 'pages/Home/Header.tsx'],
    ['pages/order/List.tsx', 'pages/order/Detail.tsx'],
  ])('同一组的页面互相引用：%s → %s', (from, to) => {
    const violations = cruise(
      { [`src/${to}`]: MODULE, [`src/${from}`]: component(`@/${to.replace(/\.tsx$/, '')}`) },
      react,
    )
    expect(violations).toEqual([])
  })

  it('跨业务只引用类型不报', () => {
    const violations = cruise(
      {
        'src/pages/user/types.ts': MODULE,
        'src/pages/order/filters.ts':
          "import type { Value } from '@/pages/user/types'\n\nexport type Copy = Value\n",
      },
      react,
    )
    expect(violations).toEqual([])
  })
})

describe('logic-not-to-jsx / no-jsx-in-logic-layers：JSX 文件不进逻辑层', () => {
  it('utils 引用 App.tsx', () => {
    const violations = cruise(
      { 'src/App.tsx': component(), 'src/utils/app.ts': importValue('@/App') },
      react,
    )
    expect(violations).toEqual(['src/utils/app.ts -> src/App.tsx (logic-not-to-jsx)'])
  })

  it('stores 引用放在 stores 目录里的 .tsx', () => {
    const violations = cruise(
      {
        'src/stores/ConfirmDialog.tsx': component(),
        'src/stores/dialog.ts': importValue('./ConfirmDialog'),
      },
      react,
    )
    expect(violations).toEqual([
      'src/stores/dialog.ts -> src/stores/ConfirmDialog.tsx (logic-not-to-jsx)',
    ])
  })

  it('组件引用放在 lib 目录里的 .tsx', () => {
    const violations = cruise(
      { 'src/lib/Icon.tsx': component(), 'src/components/Button.tsx': component('@/lib/Icon') },
      react,
    )
    expect(violations).toEqual([
      'src/components/Button.tsx -> src/lib/Icon.tsx (no-jsx-in-logic-layers)',
    ])
  })

  it('stores 引用 components 的组件只报分层规则，不重复报', () => {
    const violations = cruise(
      {
        'src/components/Toast.tsx': component(),
        'src/stores/toast.ts': importValue('@/components/Toast'),
      },
      react,
    )
    expect(violations).toEqual([
      'src/stores/toast.ts -> src/components/Toast.tsx (stores-not-to-pages-router-components-hooks-api)',
    ])
  })

  it('stores 引用 hooks 里的 .tsx 只报分层规则，不重复报', () => {
    const violations = cruise(
      {
        'src/hooks/useAuth.tsx': component(),
        'src/stores/session.ts': importValue('@/hooks/useAuth'),
      },
      react,
    )
    expect(violations).toEqual([
      'src/stores/session.ts -> src/hooks/useAuth.tsx (stores-not-to-pages-router-components-hooks-api)',
    ])
  })

  it('hooks 可以是 .tsx（Context 和 Provider 常和 hook 写在一起），组件可以引用它', () => {
    const violations = cruise(
      {
        'src/hooks/useAuth.tsx': component(),
        'src/components/Header.tsx': component('@/hooks/useAuth'),
        'src/App.tsx': component('@/hooks/useAuth'),
      },
      react,
    )
    expect(violations).toEqual([])
  })

  it('逻辑层只引用 JSX 文件里的类型不报', () => {
    const violations = cruise(
      {
        'src/App.tsx': 'export type Theme = "light" | "dark"\nexport const App = () => null\n',
        'src/utils/theme.ts': "import type { Theme } from '@/App'\n\nexport type Copy = Theme\n",
      },
      react,
    )
    expect(violations).toEqual([])
  })
})

describe('http-client-only-in-api：请求库只在 api 层', () => {
  const PACKAGES = packages({ dependencies: ['axios', 'ky'] })

  it.each([
    ['src/hooks/useUser.ts', 'axios'],
    ['src/stores/user.ts', 'ky'],
    ['src/components/User.tsx', 'axios'],
  ])('%s 引用 %s', (file, client) => {
    const violations = cruise({ ...PACKAGES, [file]: importValue(client) }, react)
    expect(violations).toEqual([
      `${file} -> node_modules/${client}/index.js (http-client-only-in-api)`,
    ])
  })

  it.each([
    ['api 层', 'src/api/user.ts'],
    ['services 目录（api 层的别名）', 'src/services/user.ts'],
    ['utils/http.ts', 'src/utils/http.ts'],
    ['lib/api-client.ts（Bulletproof React 的写法）', 'src/lib/api-client.ts'],
  ])('%s', (_, file) => {
    expect(cruise({ ...PACKAGES, [file]: importValue('axios') }, react)).toEqual([])
  })

  it('只引用类型不报', () => {
    const violations = cruise(
      {
        ...PACKAGES,
        'src/hooks/useError.ts': "import type { Value } from 'axios'\n\nexport type Copy = Value\n",
      },
      react,
    )
    expect(violations).toEqual([])
  })
})

describe('query-only-in-hooks：react-query 只在 hooks 里用', () => {
  const PACKAGES = packages({ dependencies: ['@tanstack/react-query'] })

  it.each([
    ['src/components/UserCard.tsx', component('@tanstack/react-query')],
    ['src/pages/Home.tsx', component('@tanstack/react-query')],
    ['src/api/user.ts', importValue('@tanstack/react-query')],
  ])('%s 引用 @tanstack/react-query', (file, source) => {
    const violations = cruise({ ...PACKAGES, [file]: source }, react)
    expect(violations).toEqual([
      `${file} -> node_modules/@tanstack/react-query/index.js (query-only-in-hooks)`,
    ])
  })

  it.each([
    ['hooks/', 'src/hooks/useUser.ts', importValue('@tanstack/react-query')],
    ['入口 main.tsx', 'src/main.tsx', component('@tanstack/react-query')],
    ['App.tsx 写 QueryClientProvider', 'src/App.tsx', component('@tanstack/react-query')],
    [
      '只引用类型',
      'src/components/UserCard.tsx',
      "import type { Value } from '@tanstack/react-query'\n\nexport type Copy = Value\n",
    ],
  ])('%s', (_, file, source) => {
    expect(cruise({ ...PACKAGES, [file]: source }, react)).toEqual([])
  })
})

describe('设置 httpPackage 后（与 Vue 预设相同，这里只验证 api 层的目录别名）', () => {
  const options = { ...react, httpPackage: 'packages/http' }

  it('请求库只在请求包里用：api 层也不能直接引用', () => {
    const violations = cruise(
      { ...HTTP_PACKAGE, 'src/services/user.ts': importValue('ky') },
      options,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toEqual([
      'src/services/user.ts -> node_modules/ky/index.js (http-client-only-in-api)',
    ])
  })

  it('http-package-only-in-api：hooks 引用请求包', () => {
    const violations = cruise(
      { ...HTTP_PACKAGE, 'src/hooks/useUser.ts': importValue('@local/http') },
      options,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toEqual([
      'src/hooks/useUser.ts -> packages/http/src/index.ts (http-package-only-in-api)',
    ])
  })

  it.each([['src/api/http.ts'], ['src/services/http.ts']])('api 层引用请求包：%s', (file) => {
    expect(
      cruise({ ...HTTP_PACKAGE, [file]: importValue('@local/http') }, options, HTTP_PACKAGE_LINK),
    ).toEqual([])
  })
})
