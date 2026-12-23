# React 预设

`defineConfig({ framework: 'react' })` 会开启下面的规则，共 24 条，分成五组。其中 [`http-package-only-in-api`](#http-package-only-in-api) 要写了 `httpPackage` 选项才生效：

| 分组                          | 规则数 | 管什么                                              |
| ----------------------------- | ------ | --------------------------------------------------- |
| [分层](#layers)               | 8      | 各个目录之间，依赖只能从上往下                      |
| [React 特有的约束](#react)    | 6      | 页面之间、JSX 文件的位置、请求库和 Query 的使用范围 |
| [循环依赖](./common#circular) | 1      | 不能出现 A → B → A 这样的环                         |
| [依赖卫生](./common#hygiene)  | 5      | 包要声明、路径能解析、不引用开发依赖和测试文件      |
| [接口 mock](./common#mocks)   | 4      | `src/mocks/` 和业务代码互不越界                     |

后三组和框架无关，写在 [通用规则](./common) 里。除了 `no-unused-files` 是警告，其余都是错误。每条规则都可以单独关闭、调整级别或加例外，见 [定制规则](/guide/depcheck/customize)。

这套预设面向**单页应用**：Vite + React Router + TanStack Query + zustand，这也是本仓库 `playground/react` 的技术栈。Next.js 这类由框架决定目录结构的项目（`app/` 目录、服务端组件），分层方式差别很大，不适合直接套用。

## 分层 {#layers}

```mermaid
flowchart TD
  router[router/<br/>路由表] --> pages[pages/<br/>页面]
  pages --> components[components/<br/>可复用组件]
  components --> hooks[hooks/<br/>逻辑]
  hooks --> api[api/ · services/<br/>请求与数据转换]
  hooks --> stores[stores/ · store/<br/>zustand]
  api --> types[types/<br/>领域模型类型]
  api --> utils[utils/ · lib/<br/>纯函数]
  stores --> types
  stores --> utils
  utils --> types
```

图里是层的上下顺序：上面的层可以引用下面的层，反过来不行。有两处要注意：**组件不能直接调用 api**，要经过 hooks；`api` 和 `stores` 是平级的，互相不能引用。各层具体能引用谁，以下表为准：

| 目录                | 放什么                                                  | 可以引用                                     | 不能引用                                      |
| ------------------- | ------------------------------------------------------- | -------------------------------------------- | --------------------------------------------- |
| `router/`           | 路由表                                                  | 下面所有层                                   | —                                             |
| `pages/`            | 页面，组合组件和 hooks                                  | components、hooks、api、stores、types、utils | router；[其他页面](#pages-not-to-other-pages) |
| `components/`       | 可复用的组件，数据通过 props 传入                       | hooks、stores、types、utils                  | pages、router、**api**                        |
| `hooks/`            | 自定义 hook，业务逻辑；服务端数据用 TanStack Query 封装 | api、stores、types、utils                    | pages、router、components                     |
| `api/`、`services/` | 请求函数，DTO → 领域模型的转换                          | types、utils                                 | 其余所有层                                    |
| `stores/`、`store/` | zustand store，**只放客户端 UI 状态**                   | types、utils                                 | 其余所有层，包括 **api**                      |
| `utils/`、`lib/`    | 纯函数                                                  | types                                        | 其余所有层                                    |
| `types/`            | 领域模型的类型                                          | —                                            | 其余所有层                                    |

几点说明：

- **目录名照社区常见的叫法**：`services/` 也算 api 层，`store/`（Redux 的叫法）也算 stores 层，`lib/`（shadcn/ui 把 `cn()` 放在 `lib/utils.ts`）也算 utils 层。同一个项目里两种都有也没关系
- **不在表里的目录不受约束**：`assets/`、`layouts/`、`providers/`、`contexts/` 等，以及 `src/` 根目录下的文件（`main.tsx`、`App.tsx`）
- **组件不能直接调用 api**，要经过 hooks：用 TanStack Query 的 `useQuery` / `useMutation` 封装成 `useUser()` 这样的 hook，组件只管展示
- **store 不能调用 api**：zustand 只放弹窗开关、侧栏折叠这类客户端 UI 状态。服务端数据交给 TanStack Query，它负责缓存、重新请求和失效，放进 store 就得自己实现这些。原因见 [架构决策：状态管理](/design/decisions/state)。（Vue 预设里 Pinia 可以调用 api，两边有意不同）
- **类型引用也算**：`import type { User } from '@/pages/...'` 越层同样报错。被下层用到的类型，应该挪到 `types/`

分层规则的名字形如 `components-not-to-api`，意思是「components 不能引用 api」。完整的规则名可以用 `ruleNames('react')` 查看。

装了 `@ruleo/cli` 的项目里，`pnpm ruleo info layers` 给出的就是这张表，按项目实际生效的配置算（改了源码目录、关了规则都算进去），还会标出每个目录建了没有，见 [ruleo 的命令](/cli/reference#info)。

## React 特有的约束 {#react}

### `pages-not-to-other-pages` {#pages-not-to-other-pages}

**不同的页面之间不能互相引用。**

页面通常带着只在「作为页面」时才成立的东西：用 `useParams()` 读路由参数、用 `useSearchParams()` 读查询参数、页面级的数据请求。把页面 A 嵌进页面 B，这些前提会被悄悄带进去：A 依赖的路由参数，在 B 的路由下根本不存在。

「同一个页面」按 `pages/` 下的**第一级名字**划分，同一组里可以随便引用：

```
pages/
  Home.tsx               ┐
  Home/                  │ 同一组：Home.tsx 可以引用 Home/ 下的文件
    Header.tsx           ┘
  order/                 ┐
    List.tsx             │ 同一组：同一业务的页面可以互相引用
    Detail.tsx           ┘
  user/
    Profile.tsx          ← 和 order/ 不是一组，互相引用会报错
```

只引用类型（`import type`）不受限制。

**怎么改**，按情况选一种：

- 同一业务的几个页面要互相引用 → 放进同一个目录，比如 `pages/order/`
- 页面还要当弹窗、抽屉用 → 把内容抽成 `components/OrderDetail.tsx`，页面和弹窗都引用它
- 多个业务共用的部分 → 抽到 `components/`、`hooks/` 或 `utils/`

### `logic-not-to-jsx` 和 `no-jsx-in-logic-layers`

**api、stores、types、utils 只放纯 TS 逻辑，不碰 JSX。** 这两条规则从两个方向保证这一点：

- `logic-not-to-jsx`：这几层不能引用任何 `.tsx` / `.jsx` 文件，包括 `App.tsx`
- `no-jsx-in-logic-layers`：这几层的目录里不能放 `.tsx` / `.jsx` 文件。只看文件放在哪，还没人引用的也报；要放过的文件写在 `exclude.to` 里

这几层保持纯 TS，才能脱离 React 单独测试和复用。

**hooks 不受这两条限制**，可以是 `.tsx`：React 项目里常把 Context、Provider 和对应的 hook 写在一起，比如 `hooks/useAuth.tsx` 里同时导出 `AuthProvider` 和 `useAuth()`。

**怎么改**：组件挪到 `components/`，页面挪到 `pages/`，Context 和 Provider 挪到 `hooks/`（或不受约束的 `providers/`）。逻辑层需要「弹出提示」这类能力时，不要 import 组件，而是改状态，由组件根据状态渲染：

```ts
// stores/toast.ts
import { create } from 'zustand'

interface ToastState {
  message: string | null
  show: (message: string) => void
}

export const useToastStore = create<ToastState>((set) => ({
  message: null,
  show: (message) => set({ message }),
}))
```

### `http-client-only-in-api`

**请求库只能在 api 层和封装请求客户端的文件里使用。** 包括 axios、ofetch、ky、redaxios、wretch、up-fetch、alova。

请求统一经过 `api/`（或 `services/`），接口地址、请求头、错误处理、DTO 到领域模型的转换就都只有一处。散落在组件和 hooks 里的 `axios.get`，后端一改接口就要满世界找。

封装请求客户端（比如创建带拦截器的 axios 实例）的地方也可以引用请求库，认这两种写法：

- `utils/http.ts` 或 `utils/http/`（本项目的约定）
- `lib/api-client.ts`（[Bulletproof React](https://github.com/alan2207/bulletproof-react) 的写法）

只引用类型不受限制，比如在 hooks 里处理错误时 `import type { AxiosError } from 'axios'`。

写了 `httpPackage`（请求封装做成本地 workspace 包）时，请求库只能在请求包里使用，应用代码一律不能直接引用，同 [Vue 预设](./vue#http-client-only-in-api)。

**怎么改**：在 `api/` 里写一个请求函数，在 `hooks/` 里用 TanStack Query 包一层，组件调用 hook：

```ts
// api/user.ts
import type { User } from '@/types/user'

import { http } from '@/utils/http'

export async function fetchUser(id: string): Promise<User> {
  const { data } = await http.get<User>(`/users/${id}`)
  return data
}
```

```ts
// hooks/useUser.ts
import { useQuery } from '@tanstack/react-query'

import { fetchUser } from '@/api/user'

export function useUser(id: string) {
  return useQuery({ queryKey: ['user', id], queryFn: () => fetchUser(id) })
}
```

### `http-package-only-in-api` {#http-package-only-in-api}

**应用里只有 api 层（`api/`、`services/`）能引用请求包。** 只在写了 `httpPackage`（请求包的目录，如 `'packages/http'`）时生效，规则和怎么改同 [Vue 预设](./vue#http-package-only-in-api)。

### `query-only-in-hooks`

**TanStack Query（`@tanstack/react-query`）只能在 `hooks/` 里使用。** 服务端数据统一封装成 `useXxx`，组件和页面只拿结果，查询的 key、缓存时间、失效都集中在一处。

入口 `main.tsx`、`App.tsx`（源码目录第一级的文件）也可以用：它们要写 `QueryClientProvider`、放开发工具。只引用类型不受限制。

**怎么改**：把 `useQuery` / `useMutation` 挪进 `hooks/useXxx.ts`，原来的地方调用它。
