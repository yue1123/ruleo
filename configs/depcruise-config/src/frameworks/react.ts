/**
 * React 预设：分层 + 通用依赖卫生规则 + React 特有的约束。面向单页应用（Vite + React Router + TanStack Query + zustand）。
 *
 * 分层（单向依赖，从上到下）：
 *
 *   router → pages → components → hooks → api / stores → types / utils
 *
 * - 目录别名按社区常见的叫法：`services/` 算 api 层，`store/`（Redux 的叫法）算 stores 层，`lib/`（shadcn/ui 的惯例）算 utils 层
 * - stores 是 zustand，只放客户端 UI 状态，不能调用 api：服务端数据在 hooks 里用 TanStack Query 管理（见 docs/design/decisions/state.md）
 * - hooks 允许是 .tsx：Context 和 Provider 常和对应的 hook 写在一起（如 hooks/useAuth.tsx）
 */

import type { Convention, RuleContext, FrameworkPreset, ConventionContext } from '../types.ts'

import { queryRule } from '../rules/query.ts'
import { mockRules } from '../rules/mocks.ts'
import { defineRules } from '../rules/define.ts'
import { hygieneRules } from '../rules/hygiene.ts'
import { pageIsolationRule } from '../rules/pages.ts'
import { logicFileRule, logicImportRule } from '../rules/logic.ts'
import { httpClientRule, httpPackageRules } from '../rules/http-client.ts'
import { queryConvention, sharedConventions, httpClientConvention } from '../conventions.ts'

/** 只放纯 TS 逻辑的层；hooks 不在其中，见文件开头的说明 */
const LOGIC_LAYERS = ['api', 'stores', 'types', 'utils']
const LOGIC_FILES = { logicLayers: LOGIC_LAYERS, extension: '[jt]sx' }

function reactRules(context: RuleContext) {
  const { root } = context
  return defineRules([
    pageIsolationRule('pages-not-to-other-pages', context, {
      pageLayer: 'pages',
      comment:
        '页面之间不能互相引用，页面只应出现在路由表里。按情况选一种改法：同一业务的页面放进同一个目录（如 pages/order/List.tsx 和 pages/order/Detail.tsx）就可以互相引用；页面要当弹窗、抽屉复用时，把内容抽到 components/，页面和弹窗都引用它；多个业务共用的部分抽到 components/、hooks/ 或 utils/。只引用类型（import type）不受限制。',
    }),
    logicImportRule('logic-not-to-jsx', context, {
      ...LOGIC_FILES,
      uiLayers: ['router', 'pages', 'components', 'hooks'],
      comment:
        'api / stores / types / utils 只放纯 TS 逻辑，不能引用 JSX 文件（.tsx / .jsx）。渲染相关的部分留在 components/ 或 pages/；需要和 React 打交道的逻辑（如 Context）放在 hooks/。',
    }),
    logicFileRule('no-jsx-in-logic-layers', context, {
      ...LOGIC_FILES,
      comment:
        'api / stores / types / utils 目录里不能放 JSX 文件（.tsx / .jsx）：组件请移到 components/，页面移到 pages/，Context 和 Provider 放到 hooks/。',
    }),
    httpClientRule(context, {
      // 封装请求客户端的地方：utils/http（本项目的约定）、lib/api-client（Bulletproof React 的写法）
      allowedFiles: [String.raw`^${root}/(utils|lib)/(http|api-client)(\.[cm]?[jt]s$|/)`],
      places: 'api/（services/）和 utils/http、lib/api-client',
    }),
    ...httpPackageRules(context, { places: 'api/（services/）' }),
    queryRule('query-only-in-hooks', context, {
      logicLayer: 'hooks',
      packageName: '@tanstack/react-query',
      comment:
        '@tanstack/react-query 只在 hooks/ 里使用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx 拿数据。QueryClientProvider 写在入口 main.tsx 或 App.tsx。',
    }),
  ])
}

/** 分层以外的目录约定，每条对应上面的规则；改规则时一起改 */
function reactConventions(context: ConventionContext): Convention[] {
  const { sourceDirectory: root, directories } = context
  return [
    ...sharedConventions(context),
    {
      paths: directories(['pages']).map((directory) => `${directory}<名字>/`),
      description:
        '页面按 pages/ 下的第一级名字分组：同一组里可以互相引用，不同组之间不能；多个业务共用的部分抽到 components/、hooks/ 或 utils/',
      rules: ['pages-not-to-other-pages'],
    },
    {
      paths: directories(LOGIC_LAYERS),
      description:
        '只放纯 TS 逻辑：不放 JSX 文件（.tsx / .jsx），也不引用 JSX 文件；Context 和 Provider 放 hooks/',
      rules: ['no-jsx-in-logic-layers', 'logic-not-to-jsx'],
    },
    queryConvention(context, {
      layer: 'hooks',
      packageName: '@tanstack/react-query',
      rule: 'query-only-in-hooks',
    }),
    httpClientConvention(context, [`${root}/utils/http`, `${root}/lib/api-client`]),
  ]
}

// as const 保留每条分层规则的 from / to 字面量，规则名的类型由此推导（见 rule-names.ts）
export const react = {
  // description 和文档里分层表的「放什么」一列（docs/reference/depcheck/react.md）保持一致
  layers: [
    { name: 'router', directories: ['router'], description: '路由表' },
    { name: 'pages', directories: ['pages'], description: '页面，组合组件和 hooks' },
    {
      name: 'components',
      directories: ['components'],
      description: '可复用的组件，数据通过 props 传入',
    },
    {
      name: 'hooks',
      directories: ['hooks'],
      description: '自定义 hook，业务逻辑；服务端数据用 TanStack Query 封装',
    },
    {
      name: 'api',
      directories: ['api', 'services'],
      description: '请求函数，DTO → 领域模型的转换',
    },
    {
      name: 'stores',
      directories: ['stores', 'store'],
      description: 'zustand store，只放客户端 UI 状态',
    },
    { name: 'types', directories: ['types'], description: '领域模型的类型' },
    { name: 'utils', directories: ['utils', 'lib'], description: '纯函数' },
  ],
  rules: [
    {
      from: 'pages',
      to: ['router'],
      comment:
        'pages 不能引用 router/。跳转用 react-router 的 useNavigate() 或 <Link>，读路由参数用 useParams()。',
    },
    {
      from: 'components',
      to: ['pages', 'router'],
      comment:
        'components 不能引用 pages 和 router/。页面级的数据请由页面通过 props 传入，事件用回调 props 交给页面处理。',
    },
    {
      from: 'components',
      to: ['api'],
      comment:
        'components 不能直接调用 api/services。请在 hooks/ 中封装成 useXxx（服务端数据用 TanStack Query 的 useQuery / useMutation），再在组件里使用。',
    },
    {
      from: 'hooks',
      to: ['pages', 'router', 'components'],
      comment:
        'hooks 只放逻辑，不能引用 UI 层（pages、components、router/）。需要的数据请通过参数传入。',
    },
    {
      from: 'api',
      to: ['pages', 'router', 'components', 'hooks', 'stores'],
      comment:
        'api（services）只做请求和 DTO → 领域模型转换，只能依赖 types / utils。要用的值由调用方当参数传进来（如从 store 读 token 的代码留在 hooks/）；共用的类型挪到 types/，纯函数挪到 utils/。',
    },
    {
      from: 'stores',
      to: ['pages', 'router', 'components', 'hooks', 'api'],
      comment:
        'stores（zustand）只放客户端 UI 状态，只能依赖 types / utils。服务端数据请在 hooks/ 里用 TanStack Query 管理，不要放进 store。',
    },
    {
      from: 'utils',
      to: ['pages', 'router', 'components', 'hooks', 'api', 'stores'],
      comment:
        'utils（lib）必须是纯函数，只能依赖 types。要用的数据由调用方当参数传进来；要调接口、读 store 的不是工具函数，挪到 hooks/；共用的类型挪到 types/。',
    },
    {
      from: 'types',
      to: ['pages', 'router', 'components', 'hooks', 'api', 'stores', 'utils'],
      comment:
        'types 只放类型定义，不能依赖其他层。把引用的那个类型挪到 types/ 里定义，原来的地方改成从 types/ 引用；只有那一层自己用的类型，就留在那一层，不要放进 types/。',
    },
  ],
  extraRules: (context) => [
    ...hygieneRules(context),
    ...mockRules(context),
    ...reactRules(context),
  ],
  conventions: reactConventions,
} as const satisfies FrameworkPreset
