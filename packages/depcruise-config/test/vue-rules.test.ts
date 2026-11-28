/**
 * Vue 预设里分层以外的约束（frameworks/vue.ts 的 vueRules）：每条至少一个「拦下」和一个「放行」。
 */

import { it, expect, describe } from 'vitest'

import { MODULE, cruise, packages, importValue, vueComponent } from './helpers.ts'

function importComponent(specifier: string): string {
  return vueComponent(`import Child from '${specifier}'\nconst child = Child\n`)
}

describe('views-not-to-other-views：页面之间不互相引用', () => {
  it.each([
    ['views/Home.vue', 'views/About.vue'],
    ['views/Home.vue', 'views/HomeHeader.vue'],
    ['views/Home/index.vue', 'views/About/index.vue'],
    ['views/Home/index.vue', 'pages/About.vue'],
    ['views/order/List.vue', 'views/user/Detail.vue'],
  ])('%s → %s', (from, to) => {
    const violations = cruise({
      [`src/${to}`]: vueComponent(''),
      [`src/${from}`]: importComponent(`@/${to}`),
    })
    expect(violations).toEqual([`src/${from} -> src/${to} (views-not-to-other-views)`])
  })

  it.each([
    ['views/Home.vue', 'views/Home/Header.vue'],
    ['views/Home/index.vue', 'views/Home/Header.vue'],
    ['views/Home/index.vue', 'views/Home/parts/List.vue'],
  ])('页面引用自己目录下的子组件：%s → %s', (from, to) => {
    const violations = cruise({
      [`src/${to}`]: vueComponent(''),
      [`src/${from}`]: importComponent(`@/${to}`),
    })
    expect(violations).toEqual([])
  })

  it.each([
    ['views/order/List.vue', 'views/order/Detail.vue'],
    ['views/order.vue', 'views/order/Detail.vue'],
  ])('同一业务目录下的页面互相引用：%s → %s', (from, to) => {
    const violations = cruise({
      [`src/${to}`]: vueComponent(''),
      [`src/${from}`]: importComponent(`@/${to}`),
    })
    expect(violations).toEqual([])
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
      expect(cruise({ ...USER_TYPES, [file]: source })).toEqual([])
    })

    it('引用值仍然报错', () => {
      const violations = cruise({
        ...USER_TYPES,
        'src/views/order/filters.ts': importValue('@/views/user/types'),
      })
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
      'src/App.vue': importComponent('@/views/Home.vue'),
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
