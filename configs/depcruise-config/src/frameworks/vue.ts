/**
 * Vue 预设：分层 + 通用依赖卫生规则 + Vue 特有的约束。
 *
 * 分层（单向依赖，从上到下）：
 *
 *   router → views → components → composables → stores → api → types / utils
 *
 * - 页面目录 `views/`（create-vue 的叫法）和 `pages/` 都算页面层，`composables/` 和 `hooks/` 都算逻辑层
 * - stores 是 Pinia，可以在 action 里调用 api；组件需要接口数据时，经 composables 或 store 拿
 * - 页面目录按约定式路由（vue-router 5 内置，原 unplugin-vue-router）组织：不在 `components/` 里的 `.vue` 都是页面，
 *   页面拆出来的内容放在页面旁边的 `components/` 目录里（插件要用 `exclude` 排除 `components/`）
 */

import type { Convention, RuleContext, FrameworkPreset, ConventionContext } from '../types.ts'

import { queryRule } from '../rules/query.ts'
import { mockRules } from '../rules/mocks.ts'
import { defineRules } from '../rules/define.ts'
import { hygieneRules } from '../rules/hygiene.ts'
import { sharedConventions } from '../conventions.ts'
import { httpClientRule, httpPackageRules } from '../rules/http-client.ts'
import { pageEntryRule, pageFilePattern, pageIsolationRule } from '../rules/pages.ts'

const LOGIC_LAYERS = ['composables', 'stores', 'api', 'types', 'utils']
const PAGE_FILES = { pageLayer: 'views', extension: 'vue' }

function vueRules(context: RuleContext) {
  const { root, layers } = context
  const logic = layers(LOGIC_LAYERS)
  return defineRules([
    pageEntryRule('views-only-in-router', context, {
      ...PAGE_FILES,
      // 这些层引用页面已经由分层规则报错
      checkedLayers: ['components', ...LOGIC_LAYERS],
      comment:
        '页面文件（views/、pages/ 下不在 components/ 目录里的 .vue）只能出现在路由表里，不能被其他文件 import：约定式路由会把它们都生成为页面。按情况选一种改法：它是某个页面拆出来的一部分，就挪进那个页面旁边的 components/ 目录（如 pages/user/index.vue 用的 Header.vue 放到 pages/user/components/Header.vue）；页面要当弹窗、抽屉复用时，把内容抽到 components/，页面和弹窗都引用它。只引用类型（import type）不受限制。',
    }),
    pageIsolationRule('views-not-to-other-views', context, {
      pageLayer: 'views',
      // 引用页面文件已经由 views-only-in-router 报错，这里只管其他页面目录里的 components/ 和 .ts
      exceptTargets: pageFilePattern(context, PAGE_FILES),
      comment:
        '页面之间不能互相引用：pages/user/ 下的文件（包括 pages/user/components/）只给 user 这一组页面用，按 views/、pages/ 下的第一级目录分组。多个页面都要用的组件挪到 src/components/，逻辑挪到 composables/ 或 utils/。只引用类型（import type）不受限制。',
    }),
    {
      name: 'logic-not-to-vue',
      severity: 'error',
      comment:
        'composables / stores / api / types / utils 只放 TS 逻辑，不能引用 .vue 组件。渲染相关的部分留在 components/ 或 views/，逻辑层通过返回数据和函数与组件协作。',
      from: { path: logic },
      // 引用 views / components 下的组件已经由分层规则报错，这里只管其他位置的 .vue（如 App.vue、logic 目录里的 .vue）
      to: {
        path: String.raw`\.vue$`,
        pathNot: layers(['router', 'views', 'components']),
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'no-vue-in-logic-layers',
      severity: 'error',
      comment:
        '.vue 组件不能放在 composables / stores / api / types / utils 目录里：组件请移到 components/，页面移到 views/。',
      from: { pathNot: logic },
      to: { path: String.raw`${logic}.*\.vue$` },
    },
    httpClientRule(context, {
      allowedFiles: [String.raw`^${root}/utils/http(\.[cm]?[jt]s$|/)`],
      places: 'api/ 和 utils/http',
    }),
    ...httpPackageRules(context, { places: 'api/' }),
    queryRule('query-only-in-composables', context, {
      logicLayer: 'composables',
      packageName: '@tanstack/vue-query',
      comment:
        '@tanstack/vue-query 只在 composables/ 里使用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx 拿数据。安装 VueQueryPlugin 写在入口 main.ts。',
    }),
  ])
}

/** 分层以外的目录约定，每条对应上面的规则；改规则时一起改 */
function vueConventions(context: ConventionContext): Convention[] {
  const { sourceDirectory: root, directories, httpPackage } = context
  return [
    ...sharedConventions(context, { entry: 'main.ts' }),
    {
      paths: directories(['views']).map((directory) => `${directory}**/*.vue`),
      description:
        '页面文件：页面目录下不在 components/ 里的 .vue 都是页面（约定式路由），只能出现在路由表里，不能被其他文件 import',
      rules: ['views-only-in-router'],
    },
    {
      paths: directories(['views']).map((directory) => `${directory}<名字>/components/`),
      description:
        '页面拆出来的组件放在页面旁边的 components/ 里，只给这一组页面用：页面目录按第一级名字分组，不同组之间不能互相引用',
      rules: ['views-not-to-other-views'],
    },
    {
      paths: directories(LOGIC_LAYERS),
      description: '只放 TS 逻辑：不放 .vue 文件，也不引用 .vue 组件',
      rules: ['no-vue-in-logic-layers', 'logic-not-to-vue'],
    },
    {
      paths: directories(['composables']),
      description:
        '@tanstack/vue-query 只在这里用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx',
      rules: ['query-only-in-composables'],
    },
    httpPackage === undefined
      ? {
          paths: [...directories(['api']), `${root}/utils/http`],
          description: '请求库（axios、ky 等）只能在这里用，其他地方调用 api 层封装好的请求函数',
          rules: ['http-client-only-in-api'],
        }
      : {
          paths: [`${httpPackage}/`],
          description:
            '请求层的本地包：请求库（axios、ky 等）只能在这个包里用，应用里只有 api 层能引用这个包',
          rules: ['http-client-only-in-api', 'http-package-only-in-api'],
        },
  ]
}

// as const 保留每条分层规则的 from / to 字面量，规则名的类型由此推导（见 rule-names.ts）
export const vue = {
  // description 和文档里分层表的「放什么」一列（docs/reference/depcheck/vue.md）保持一致
  layers: [
    { name: 'router', directories: ['router'], description: '路由表' },
    { name: 'views', directories: ['views', 'pages'], description: '页面，组合组件和逻辑' },
    {
      name: 'components',
      directories: ['components'],
      description: '可复用的组件，数据通过 props 传入',
    },
    {
      name: 'composables',
      directories: ['composables', 'hooks'],
      description: '组合式函数，业务逻辑',
    },
    { name: 'stores', directories: ['stores'], description: 'Pinia store' },
    { name: 'api', directories: ['api'], description: '请求函数，DTO → 领域模型的转换' },
    { name: 'types', directories: ['types'], description: '领域模型的类型' },
    { name: 'utils', directories: ['utils'], description: '纯函数' },
  ],
  rules: [
    {
      from: 'views',
      to: ['router'],
      comment:
        'views/pages 不能引用 router/。跳转用 vue-router 的 useRouter() 或 <RouterLink>，读路由参数用 useRoute()。',
    },
    {
      from: 'components',
      to: ['views', 'router'],
      comment:
        'components 不能引用 views/pages 和 router/。页面级的数据请由页面通过 props 传入，事件用 emit 交给页面处理。',
    },
    {
      from: 'components',
      to: ['api'],
      comment:
        'components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用 @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。',
    },
    {
      from: 'composables',
      to: ['views', 'router', 'components'],
      comment:
        'composables/hooks 只放逻辑，不能引用 UI 层（views/pages、components、router/）。需要的数据请通过参数传入。',
    },
    {
      from: 'stores',
      to: ['views', 'router', 'components', 'composables'],
      comment:
        'stores（Pinia）只能依赖 api / types / utils。需要把 store 和其他逻辑组合时，在 composables/ 里组合。',
    },
    {
      from: 'api',
      to: ['views', 'router', 'components', 'composables', 'stores'],
      comment: 'api 只做请求和 DTO → 领域模型转换，只能依赖 types / utils。',
    },
    {
      from: 'utils',
      to: ['views', 'router', 'components', 'composables', 'stores', 'api'],
      comment: 'utils 必须是纯函数，只能依赖 types。',
    },
    {
      from: 'types',
      to: ['views', 'router', 'components', 'composables', 'stores', 'api', 'utils'],
      comment: 'types 只放类型定义，不能依赖其他层。',
    },
  ],
  extraRules: (context) => [
    // 约定式路由的页面经虚拟模块 vue-router/auto-routes 加载，从 main.ts 找不到，页面文件也是入口
    ...hygieneRules(context, { extraEntries: [pageFilePattern(context, PAGE_FILES)] }),
    ...mockRules(context),
    ...vueRules(context),
  ],
  conventions: vueConventions,
} as const satisfies FrameworkPreset
