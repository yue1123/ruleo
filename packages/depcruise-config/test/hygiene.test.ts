/**
 * 通用的依赖卫生规则（rules/hygiene.ts）：每条至少一个「拦下」和一个「放行」。
 */

import { it, expect, describe } from 'vitest'

import { MODULE, cruise, packages, importValue, vueComponent } from './helpers.ts'

describe('no-non-package-json：引用的包要在 package.json 里声明', () => {
  it('装了但没声明的包', () => {
    const violations = cruise({
      ...packages({ installed: ['lodash'] }),
      'src/utils/a.ts': importValue('lodash'),
    })
    expect(violations).toEqual([
      'src/utils/a.ts -> node_modules/lodash/index.js (no-non-package-json)',
    ])
  })

  it('声明在 dependencies 里的包', () => {
    const violations = cruise({
      ...packages({ dependencies: ['lodash'] }),
      'src/utils/a.ts': importValue('lodash'),
    })
    expect(violations).toEqual([])
  })
})

describe('not-to-unresolvable：引用的路径要能解析', () => {
  it('不存在的文件', () => {
    const violations = cruise({ 'src/utils/a.ts': importValue('./missing') })
    expect(violations).toEqual(['src/utils/a.ts -> ./missing (not-to-unresolvable)'])
  })

  it.each(['virtual:uno.css', '~icons/mdi/home', 'vue-router/auto-routes'])(
    '构建插件的虚拟模块 %s',
    (specifier) => {
      const violations = cruise({ 'src/utils/a.ts': importValue(specifier) })
      expect(violations).toEqual([])
    },
  )

  it('Vite 带查询参数的资源引用', () => {
    const violations = cruise({
      'src/assets/logo.svg': '<svg />\n',
      'src/utils/a.ts': importValue('../assets/logo.svg?url'),
    })
    expect(violations).toEqual([])
  })

  it('exports 里把某个环境写成 null 的包（msw 的 msw/browser、msw/node）', () => {
    // 写成 JSON 字符串：值是 null 的条件正是要测的写法
    const entry = (name: string, excluded: string) =>
      `{ "types": "./${name}.d.ts", "${excluded}": null, "default": "./${name}.js" }`
    const violations = cruise({
      ...packages({ devDependencies: ['msw'] }),
      'node_modules/msw/package.json': `{ "name": "msw", "exports": { "./browser": ${entry('browser', 'node')}, "./node": ${entry('node', 'browser')} } }`,
      'node_modules/msw/browser.js': 'export const value = 1\n',
      'node_modules/msw/browser.d.ts': 'export declare const value: number\n',
      'node_modules/msw/node.js': 'export const value = 1\n',
      'node_modules/msw/node.d.ts': 'export declare const value: number\n',
      'src/mocks/browser.ts': importValue('msw/browser'),
      'src/mocks/server.ts': importValue('msw/node'),
    })
    expect(violations).toEqual([])
  })
})

describe('not-to-dev-dep：业务代码不引用 devDependencies', () => {
  const PACKAGES = packages({ devDependencies: ['vitest'] })

  it('业务代码引用开发依赖', () => {
    const violations = cruise({ ...PACKAGES, 'src/utils/a.ts': importValue('vitest') })
    expect(violations).toEqual(['src/utils/a.ts -> node_modules/vitest/index.js (not-to-dev-dep)'])
  })

  it('.vue 组件引用开发依赖', () => {
    const violations = cruise({
      ...PACKAGES,
      'src/components/A.vue': vueComponent("import { value } from 'vitest'\nconst copy = value\n"),
    })
    expect(violations).toEqual([
      'src/components/A.vue -> node_modules/vitest/index.js (not-to-dev-dep)',
    ])
  })

  it.each([
    [
      '只引用类型',
      'src/utils/a.ts',
      "import type { Value } from 'vitest'\n\nexport type Copy = Value\n",
    ],
    ['测试文件', 'src/utils/a.test.ts', importValue('vitest')],
    ['测试初始化文件', 'src/test-setup.ts', "import 'vitest'\n"],
    ['Testing Library 惯例的 test-utils', 'src/utils/test-utils.tsx', importValue('vitest')],
    ['Bulletproof React 惯例的 testing/ 目录', 'src/testing/mocks.ts', importValue('vitest')],
    ['类型声明文件里的三斜线引用', 'src/env.d.ts', '/// <reference types="vitest" />\n'],
    ['mocks/（只在开发环境和测试里加载）', 'src/mocks/handlers.ts', importValue('vitest')],
  ])('%s', (_, file, source) => {
    expect(cruise({ ...PACKAGES, [file]: source })).toEqual([])
  })
})

describe('not-to-test：业务代码不引用测试文件', () => {
  it('业务代码引用测试文件', () => {
    const violations = cruise({
      'src/utils/a.test.ts': MODULE,
      'src/utils/b.ts': importValue('./a.test'),
    })
    expect(violations).toEqual(['src/utils/b.ts -> src/utils/a.test.ts (not-to-test)'])
  })

  it('测试文件之间互相引用', () => {
    const violations = cruise({
      'src/utils/a.test.ts': MODULE,
      'src/utils/b.test.ts': importValue('./a.test'),
    })
    expect(violations).toEqual([])
  })

  it('业务代码引用源码目录下的 testing/', () => {
    const violations = cruise({
      'src/testing/render.ts': MODULE,
      'src/utils/b.ts': importValue('@/testing/render'),
    })
    expect(violations).toEqual(['src/utils/b.ts -> src/testing/render.ts (not-to-test)'])
  })

  it('sourceDirectory 改了以后，testing/ 跟着认它下面的第一层', () => {
    const violations = cruise(
      { 'app/testing/render.ts': MODULE, 'app/utils/b.ts': importValue('../testing/render') },
      { sourceDirectory: 'app' },
    )
    expect(violations).toEqual(['app/utils/b.ts -> app/testing/render.ts (not-to-test)'])
  })
})

describe('业务目录里叫 testing 的不是测试文件', () => {
  const PAGE = 'src/views/testing/Index.vue'
  const APP = {
    'src/main.ts': "import { routes } from './router'\n\nexport const app = routes\n",
    'src/router/index.ts': `export const routes = [{ component: () => import('@/views/testing/Index.vue') }]\n`,
  }

  it('路由表引用它不算引用测试文件', () => {
    const violations = cruise({ ...APP, [PAGE]: vueComponent('') })
    expect(violations).toEqual([])
  })

  it('它自己的依赖照常检查：分层和开发依赖', () => {
    const violations = cruise({
      ...packages({ devDependencies: ['vitest'] }),
      ...APP,
      [PAGE]: vueComponent(
        "import { routes } from '@/router'\nimport { value } from 'vitest'\nconst copy = [routes, value]\n",
      ),
    })
    expect(violations).toEqual([
      'src/router/index.ts -> src/views/testing/Index.vue (no-circular)',
      `${PAGE} -> node_modules/vitest/index.js (not-to-dev-dep)`,
      `${PAGE} -> src/router/index.ts (views-not-to-router)`,
    ])
  })
})

describe('no-unused-files：从 main.ts 引用不到的文件（警告）', () => {
  const APP = {
    'src/main.ts':
      "import App from './App.vue'\nimport { routes } from './router'\n\nexport const app = [App, routes]\n",
    'src/App.vue': vueComponent("import Used from '@/components/Used.vue'\nconst used = Used\n"),
    'src/router/index.ts':
      "export const routes = [{ component: () => import('@/views/Home.vue') }]\n",
    'src/components/Used.vue': vueComponent(''),
    'src/views/Home.vue': vueComponent(''),
    'src/env.d.ts': 'declare const VERSION: string\n',
    'src/utils/a.test.ts': MODULE,
  }

  it('报出引用不到的文件；动态 import 的页面、类型声明和测试文件不报', () => {
    const violations = cruise({ ...APP, 'src/components/Unused.vue': vueComponent('') })
    // 引用不到的文件报在它自己身上（from 和 to 都是它）
    expect(violations).toEqual([
      'src/components/Unused.vue -> src/components/Unused.vue (no-unused-files)',
    ])
  })

  describe('约定式路由：页面由插件经虚拟模块加载，页面文件也是入口', () => {
    const FILE_BASED = {
      'src/main.ts': "import App from './App.vue'\n\nexport const app = App\n",
      'src/App.vue': vueComponent(''),
      'src/pages/index.vue': vueComponent(''),
      'src/pages/users/[id].vue': vueComponent(''),
      'src/pages/(admin)/dashboard/index.vue': vueComponent(
        "import Chart from './components/Chart.vue'\nconst chart = Chart\n",
      ),
      'src/pages/(admin)/dashboard/components/Chart.vue': vueComponent(''),
    }

    it('页面和页面引用的组件不报', () => {
      expect(cruise(FILE_BASED)).toEqual([])
    })

    it('页面目录的 components/ 里没人用的组件照样报', () => {
      const unused = 'src/pages/(admin)/dashboard/components/Unused.vue'
      const violations = cruise({ ...FILE_BASED, [unused]: vueComponent('') })
      expect(violations).toEqual([`${unused} -> ${unused} (no-unused-files)`])
    })

    it('React 预设不把页面文件当入口', () => {
      const violations = cruise(
        {
          'src/main.tsx': "import { App } from './App'\n\nexport const root = App\n",
          'src/App.tsx': 'export const App = () => null\n',
          'src/pages/Home.tsx': 'export const Home = () => null\n',
        },
        { framework: 'react' },
      )
      expect(violations).toEqual(['src/pages/Home.tsx -> src/pages/Home.tsx (no-unused-files)'])
    })
  })

  it('mocks/ 里没被入口引用的文件不报（测试用的 server 只被 test-setup 引用）', () => {
    const violations = cruise({
      ...APP,
      'src/mocks/server.ts': MODULE,
      'src/test-setup.ts': "import '@/mocks/server'\n",
    })
    expect(violations).toEqual([])
  })

  it('React 的入口 main.tsx 同样适用', () => {
    const violations = cruise(
      {
        'src/main.tsx': "import { App } from './App'\n\nexport const root = App\n",
        'src/App.tsx': 'export const App = () => null\n',
        'src/components/Unused.tsx': 'export const Unused = () => null\n',
      },
      { framework: 'react' },
    )
    expect(violations).toEqual([
      'src/components/Unused.tsx -> src/components/Unused.tsx (no-unused-files)',
    ])
  })

  it('没有 main.ts 时不报（如组件库）', () => {
    const violations = cruise({ 'src/components/Unused.vue': vueComponent('') })
    expect(violations).toEqual([])
  })
})
