/**
 * Vue 预设里分层以外的约束（frameworks/vue.ts 的 vueRules）：每条至少一个「拦下」和一个「放行」。
 */

import { it, expect, describe } from 'vitest'

import {
  MODULE,
  cruise,
  packages,
  importValue,
  HTTP_PACKAGE,
  vueComponent,
  HTTP_PACKAGE_LINK,
} from './helpers.ts'

/** 页面相关的用例没有入口 main.ts，页面文件引用不到的组件会被 no-unused-files 报出来，与这里要测的无关 */
const PAGE_RULES = { rules: { 'no-unused-files': 'off' } } as const

function importComponent(specifier: string): string {
  return vueComponent(`import Child from '${specifier}'\nconst child = Child\n`)
}

describe('views-only-in-router：页面文件只出现在路由表里', () => {
  it.each([
    ['views/Home.vue', 'views/About.vue'],
    ['views/Home.vue', 'views/HomeHeader.vue'],
    ['views/Home/index.vue', 'views/Home/Header.vue'],
    ['views/Home/index.vue', 'views/Home/parts/List.vue'],
    ['views/order/List.vue', 'views/order/Detail.vue'],
    ['views/order/List.vue', 'views/user/Detail.vue'],
    ['pages/user/index.vue', 'pages/user/about.vue'],
    ['pages/user/components/Header.vue', 'pages/user/index.vue'],
    ['App.vue', 'views/Home.vue'],
  ])('%s → %s', (from, to) => {
    const violations = cruise(
      {
        [`src/${to}`]: vueComponent(''),
        [`src/${from}`]: importComponent(`@/${to}`),
      },
      PAGE_RULES,
    )
    // 页面放在别的业务目录里时，只报这一条，不再重复报 views-not-to-other-views
    expect(violations).toEqual([`src/${from} -> src/${to} (views-only-in-router)`])
  })

  it.each([
    ['router/index.ts', 'views/Home.vue'],
    ['router/routes.ts', 'pages/user/[id].vue'],
  ])('路由表引用页面：%s → %s', (from, to) => {
    const violations = cruise(
      {
        [`src/${to}`]: vueComponent(''),
        [`src/${from}`]: `export const routes = [{ component: () => import('@/${to}') }]\n`,
      },
      PAGE_RULES,
    )
    expect(violations).toEqual([])
  })

  it.each([
    ['views/Home.vue', 'views/Home/components/Header.vue'],
    ['views/Home/index.vue', 'views/Home/components/Header.vue'],
    ['views/Home/index.vue', 'views/Home/components/parts/List.vue'],
    ['pages/components/Layout.vue', 'pages/components/Sidebar.vue'],
    ['pages/user/about/index.vue', 'pages/user/components/Header.vue'],
    ['pages/user/index.vue', 'pages/user/about/components/Card.vue'],
    ['pages/users/[id]/index.vue', 'pages/users/[id]/components/Profile.vue'],
    ['pages/(admin)/dashboard.vue', 'pages/(admin)/components/Chart.vue'],
  ])('页面引用 components/ 里的组件：%s → %s', (from, to) => {
    const violations = cruise(
      {
        [`src/${to}`]: vueComponent(''),
        [`src/${from}`]: importComponent(`@/${to}`),
      },
      PAGE_RULES,
    )
    expect(violations).toEqual([])
  })

  it('components/ 引用页面只报分层规则，不重复报', () => {
    const violations = cruise(
      {
        'src/pages/user/[id].vue': vueComponent(''),
        'src/components/UserCard.vue': importComponent('@/pages/user/[id].vue'),
      },
      PAGE_RULES,
    )
    expect(violations).toEqual([
      'src/components/UserCard.vue -> src/pages/user/[id].vue (components-not-to-views-router)',
    ])
  })

  it('只引用页面文件的类型不报', () => {
    const violations = cruise(
      {
        'src/views/user/index.vue': vueComponent('export interface Filters { page: number }\n'),
        'src/views/user/components/Table.vue': vueComponent(
          "import type { Filters } from '../index.vue'\ndefineProps<{ filters: Filters }>()\n",
        ),
      },
      PAGE_RULES,
    )
    expect(violations).toEqual([])
  })
})

describe('views-not-to-other-views：页面目录之间不互相引用', () => {
  it.each([
    ['views/Home/index.vue', 'views/About/components/Header.vue'],
    ['views/Home.vue', 'pages/About/components/Header.vue'],
    ['pages/order/components/Table.vue', 'pages/user/components/Avatar.vue'],
  ])('%s → %s', (from, to) => {
    const violations = cruise(
      {
        [`src/${to}`]: vueComponent(''),
        [`src/${from}`]: importComponent(`@/${to}`),
      },
      PAGE_RULES,
    )
    expect(violations).toEqual([`src/${from} -> src/${to} (views-not-to-other-views)`])
  })

  describe('跨业务引用另一个页面目录里的文件', () => {
    const USER_TYPES = { 'src/views/user/types.ts': MODULE }

    it.each([
      [
        '.ts',
        'src/views/order/filters.ts',
        "import type { Value } from '@/views/user/types'\n\nexport type Copy = Value\n",
      ],
      [
        '.vue',
        'src/views/order/List.vue',
        vueComponent(
          "import type { Value } from '@/views/user/types'\ndefineProps<{ value: Value }>()\n",
        ),
      ],
    ])('只引用类型（%s）不报', (_, file, source) => {
      expect(cruise({ ...USER_TYPES, [file]: source }, PAGE_RULES)).toEqual([])
    })

    it('引用值仍然报错', () => {
      const violations = cruise(
        { ...USER_TYPES, 'src/views/order/filters.ts': importValue('@/views/user/types') },
        PAGE_RULES,
      )
      expect(violations).toEqual([
        'src/views/order/filters.ts -> src/views/user/types.ts (views-not-to-other-views)',
      ])
    })
  })
})

describe('logic-not-to-vue / no-vue-in-logic-layers：.vue 只在 UI 层', () => {
  it('逻辑层引用 App.vue', () => {
    const violations = cruise({
      'src/App.vue': vueComponent(''),
      'src/composables/useApp.ts': importValue('@/App.vue'),
    })
    expect(violations).toEqual(['src/composables/useApp.ts -> src/App.vue (logic-not-to-vue)'])
  })

  it('逻辑层引用放在逻辑目录里的 .vue', () => {
    const violations = cruise({
      'src/stores/Dialog.vue': vueComponent(''),
      'src/stores/dialog.ts': importValue('./Dialog.vue'),
    })
    expect(violations).toEqual(['src/stores/dialog.ts -> src/stores/Dialog.vue (logic-not-to-vue)'])
  })

  it('组件引用放在逻辑目录里的 .vue', () => {
    const violations = cruise({
      'src/composables/Modal.vue': vueComponent(''),
      'src/components/Button.vue': importComponent('@/composables/Modal.vue'),
    })
    expect(violations).toEqual([
      'src/components/Button.vue -> src/composables/Modal.vue (no-vue-in-logic-layers)',
    ])
  })

  it('逻辑层引用 components 的组件只报分层规则，不重复报', () => {
    const violations = cruise({
      'src/components/Button.vue': vueComponent(''),
      'src/composables/useButton.ts': importValue('@/components/Button.vue'),
    })
    expect(violations).toEqual([
      'src/composables/useButton.ts -> src/components/Button.vue (composables-not-to-views-router-components)',
    ])
  })

  it('UI 层之间引用 .vue', () => {
    const violations = cruise({
      'src/components/Button.vue': vueComponent(''),
      'src/views/Home.vue': importComponent('@/components/Button.vue'),
      'src/App.vue': importComponent('@/components/Button.vue'),
      'src/main.ts': "import App from './App.vue'\n\nexport const app = App\n",
    })
    expect(violations).toEqual([])
  })
})

describe('http-client-only-in-api：请求库只在 api 层', () => {
  const PACKAGES = packages({ dependencies: ['axios', 'ofetch'] })

  it.each([
    ['src/composables/useUser.ts', 'axios'],
    ['src/stores/user.ts', 'ofetch'],
    ['src/utils/format.ts', 'axios'],
  ])('%s 引用 %s', (file, client) => {
    const violations = cruise({ ...PACKAGES, [file]: importValue(client) })
    expect(violations).toEqual([
      `${file} -> node_modules/${client}/index.js (http-client-only-in-api)`,
    ])
  })

  it('.vue 组件引用请求库', () => {
    const violations = cruise({
      ...PACKAGES,
      'src/components/User.vue': vueComponent(
        "import { value } from 'axios'\nconst copy = value\n",
      ),
    })
    expect(violations).toEqual([
      'src/components/User.vue -> node_modules/axios/index.js (http-client-only-in-api)',
    ])
  })

  it.each([
    ['api 层', 'src/api/user.ts', importValue('axios')],
    ['utils/http.ts', 'src/utils/http.ts', importValue('axios')],
    ['utils/http/ 目录', 'src/utils/http/client.ts', importValue('axios')],
    [
      '只引用类型',
      'src/composables/useError.ts',
      "import type { Value } from 'axios'\n\nexport type Copy = Value\n",
    ],
  ])('%s', (_, file, source) => {
    expect(cruise({ ...PACKAGES, 'src/api/index.ts': MODULE, [file]: source })).toEqual([])
  })
})

const WITH_HTTP_PACKAGE = { httpPackage: 'packages/http' }

describe('设置 httpPackage 后：请求库只在请求包里用', () => {
  it.each([
    ['api 层', 'src/api/user.ts'],
    ['utils/http.ts', 'src/utils/http.ts'],
    ['composables', 'src/composables/useUser.ts'],
  ])('应用代码引用请求库：%s', (_, file) => {
    const violations = cruise(
      { ...HTTP_PACKAGE, [file]: importValue('ky') },
      WITH_HTTP_PACKAGE,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toEqual([`${file} -> node_modules/ky/index.js (http-client-only-in-api)`])
  })

  it('请求包自己引用请求库、应用只引用请求库的类型：都不报', () => {
    const violations = cruise(
      {
        ...HTTP_PACKAGE,
        'src/api/user.ts': importValue('@local/http'),
        'src/composables/useError.ts':
          "import type { Value } from 'ky'\n\nexport type Copy = Value\n",
      },
      WITH_HTTP_PACKAGE,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toEqual([])
  })
})

describe('http-package-only-in-api：应用里只有 api 层引用请求包', () => {
  it.each([
    ['src/composables/useUser.ts'],
    ['src/stores/user.ts'],
    ['src/utils/format.ts'],
    ['src/main.ts'],
  ])('%s 引用请求包', (file) => {
    const violations = cruise(
      { ...HTTP_PACKAGE, [file]: importValue('@local/http') },
      WITH_HTTP_PACKAGE,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toContain(`${file} -> packages/http/src/index.ts (http-package-only-in-api)`)
  })

  it('.vue 组件引用请求包', () => {
    const violations = cruise(
      {
        ...HTTP_PACKAGE,
        'src/components/User.vue': vueComponent(
          "import { value } from '@local/http'\nconst copy = value\n",
        ),
      },
      WITH_HTTP_PACKAGE,
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toContain(
      'src/components/User.vue -> packages/http/src/index.ts (http-package-only-in-api)',
    )
  })

  it.each([
    ['api 层', 'src/api/http.ts', importValue('@local/http')],
    [
      '只引用类型',
      'src/composables/useError.ts',
      "import type { Value } from '@local/http'\n\nexport type Copy = Value\n",
    ],
  ])('%s', (_, file, source) => {
    expect(
      cruise({ ...HTTP_PACKAGE, [file]: source }, WITH_HTTP_PACKAGE, HTTP_PACKAGE_LINK),
    ).toEqual([])
  })

  it('没写 httpPackage 时不检查', () => {
    const violations = cruise(
      { ...HTTP_PACKAGE, 'src/composables/useUser.ts': importValue('@local/http') },
      {},
      HTTP_PACKAGE_LINK,
    )
    expect(violations).toEqual([])
  })
})

describe('query-only-in-composables：vue-query 只在 composables 里用', () => {
  const PACKAGES = packages({ dependencies: ['@tanstack/vue-query'] })

  it.each([
    ['src/components/UserCard.vue', 'vue'],
    ['src/views/Home.vue', 'vue'],
    ['src/stores/user.ts', 'ts'],
    ['src/api/user.ts', 'ts'],
  ])('%s 引用 @tanstack/vue-query', (file, kind) => {
    const source =
      kind === 'vue'
        ? vueComponent("import { value } from '@tanstack/vue-query'\nconst copy = value\n")
        : importValue('@tanstack/vue-query')
    const violations = cruise({ ...PACKAGES, [file]: source })
    expect(violations).toEqual([
      `${file} -> node_modules/@tanstack/vue-query/index.js (query-only-in-composables)`,
    ])
  })

  it.each([
    ['composables/', 'src/composables/useUser.ts', importValue('@tanstack/vue-query')],
    ['hooks/（composables 的别名）', 'src/hooks/useUser.ts', importValue('@tanstack/vue-query')],
    ['入口 main.ts 安装插件', 'src/main.ts', importValue('@tanstack/vue-query')],
    [
      'App.vue',
      'src/App.vue',
      vueComponent("import { value } from '@tanstack/vue-query'\nconst copy = value\n"),
    ],
    [
      '只引用类型',
      'src/components/UserCard.vue',
      vueComponent(
        "import type { Value } from '@tanstack/vue-query'\ndefineProps<{ value: Value }>()\n",
      ),
    ],
  ])('%s', (_, file, source) => {
    expect(cruise({ ...PACKAGES, [file]: source })).toEqual([])
  })
})
