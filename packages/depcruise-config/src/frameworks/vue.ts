/**
 * Vue 预设：分层 + 通用依赖卫生规则 + Vue 特有的约束。
 *
 * 分层（单向依赖，从上到下）：
 *
 *   router → views → components → composables → stores → api → types / utils
 *
 * - 页面目录 `views/`（create-vue 的叫法）和 `pages/` 都算页面层，`composables/` 和 `hooks/` 都算逻辑层
 * - stores 是 Pinia，可以在 action 里调用 api；组件需要接口数据时，经 composables 或 store 拿
 */

import type { RuleContext, FrameworkPreset } from '../types.ts'

import { queryRule } from '../rules/query.ts'
import { mockRules } from '../rules/mocks.ts'
import { defineRules } from '../rules/define.ts'
import { hygieneRules } from '../rules/hygiene.ts'
import { pageIsolationRule } from '../rules/pages.ts'
import { httpClientRule } from '../rules/http-client.ts'

const PAGE_DIRECTORIES = ['views', 'pages']
const LOGIC_LAYERS = ['composables', 'stores', 'api', 'types', 'utils']

function vueRules(context: RuleContext) {
  const { root, layers } = context
  const logic = layers(LOGIC_LAYERS)
  return defineRules([
    pageIsolationRule('views-not-to-other-views', context, {
      directories: PAGE_DIRECTORIES,
      comment:
        '页面之间不能互相引用，页面只应出现在路由表里。按情况选一种改法：同一业务的页面放进同一个目录（如 views/order/List.vue 和 views/order/Detail.vue）就可以互相引用；页面要当弹窗、抽屉复用时，把内容抽到 components/，页面和弹窗都引用它；多个业务共用的部分抽到 components/、composables/ 或 utils/。只引用类型（import type）不受限制。',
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
      apiLayer: 'api',
      allowedFiles: [String.raw`^${root}/utils/http(\.[cm]?[jt]s$|/)`],
      places: 'api/ 和 utils/http',
    }),
    queryRule('query-only-in-composables', context, {
      logicLayer: 'composables',
      packageName: '@tanstack/vue-query',
      comment:
        '@tanstack/vue-query 只在 composables/ 里使用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx 拿数据。安装 VueQueryPlugin 写在入口 main.ts。',
    }),
  ])
}

// as const 保留每条分层规则的 from / to 字面量，规则名的类型由此推导（见 rule-names.ts）
export const vue = {
  layers: [
    { name: 'router', directories: ['router'] },
    { name: 'views', directories: PAGE_DIRECTORIES },
    { name: 'components', directories: ['components'] },
    { name: 'composables', directories: ['composables', 'hooks'] },
    { name: 'stores', directories: ['stores'] },
    { name: 'api', directories: ['api'] },
    { name: 'types', directories: ['types'] },
    { name: 'utils', directories: ['utils'] },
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
  extraRules: (context) => [...hygieneRules(context), ...mockRules(context), ...vueRules(context)],
} as const satisfies FrameworkPreset
