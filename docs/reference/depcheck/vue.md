# Vue 预设

`defineConfig({ framework: 'vue' })` 会开启下面的规则，共 25 条，分成五组。其中 [`http-package-only-in-api`](#http-package-only-in-api) 要写了 `httpPackage` 选项才生效：

| 分组                          | 规则数 | 管什么                                                 |
| ----------------------------- | ------ | ------------------------------------------------------ |
| [分层](#layers)               | 8      | 各个目录之间，依赖只能从上往下                         |
| [Vue 特有的约束](#vue)        | 7      | 页面目录、`.vue` 文件的位置、请求库和 Query 的使用范围 |
| [循环依赖](./common#circular) | 1      | 不能出现 A → B → A 这样的环                            |
| [依赖卫生](./common#hygiene)  | 5      | 包要声明、路径能解析、不引用开发依赖和测试文件         |
| [接口 mock](./common#mocks)   | 4      | `src/mocks/` 和业务代码互不越界                        |

后三组和框架无关，React 预设里也有，写在 [通用规则](./common) 里。

除了 `no-unused-files` 是警告，其余都是错误。每条规则都可以单独关闭、调整级别或加例外，见 [定制规则](/guide/depcheck/customize)。

## 分层 {#layers}

```mermaid
flowchart TD
  router[router/<br/>路由表] --> views[views/ · pages/<br/>页面]
  views --> components[components/<br/>可复用组件]
  components --> composables[composables/ · hooks/<br/>逻辑]
  composables --> stores[stores/<br/>Pinia]
  stores --> api[api/<br/>请求与数据转换]
  api --> types[types/<br/>领域模型类型]
  api --> utils[utils/<br/>纯函数]
  utils --> types
```

图里是层的上下顺序：上面的层可以引用下面的层，反过来不行。有一处例外：**组件不能直接调用 api**，要经过 composables 或 store。各层具体能引用谁，以下表为准：

| 目录                     | 放什么                            | 可以引用                                           | 不能引用                                                                             |
| ------------------------ | --------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `router/`                | 路由表                            | 下面所有层                                         | —                                                                                    |
| `views/`、`pages/`       | 页面，组合组件和逻辑              | components、composables、stores、api、types、utils | router；[页面文件](#views-only-in-router)、[其他页面目录](#views-not-to-other-views) |
| `components/`            | 可复用的组件，数据通过 props 传入 | composables、stores、types、utils                  | views、router、**api**                                                               |
| `composables/`、`hooks/` | 组合式函数，业务逻辑              | stores、api、types、utils                          | views、router、components                                                            |
| `stores/`                | Pinia store                       | api、types、utils                                  | views、router、components、composables                                               |
| `api/`                   | 请求函数，DTO → 领域模型的转换    | types、utils                                       | 其余所有层                                                                           |
| `utils/`                 | 纯函数                            | types                                              | 其余所有层                                                                           |
| `types/`                 | 领域模型的类型                    | —                                                  | 其余所有层                                                                           |

几点说明：

- **目录名有两种写法**：`views/` 和 `pages/` 都算页面层（create-vue 的叫法是 `views`），`composables/` 和 `hooks/` 都算逻辑层。同一个项目里两种都有也没关系
- **不在表里的目录不受约束**：`assets/`、`layouts/`、`plugins/`、`directives/` 等，以及 `src/` 根目录下的文件（`main.ts`、`App.vue`）
- **组件不能直接调用 api**，要经过 composables 或 store。这样请求、缓存、加载状态都集中在逻辑层，组件只管展示
- **store 可以调用 api**：Pinia 在 action 里发请求是 Vue 社区的常见写法。服务端数据仍然推荐在 composables 里用 `@tanstack/vue-query` 管理，原因见 [架构决策：状态管理](/design/decisions/state)
- **类型引用也算**：`import type { User } from '@/views/...'` 越层同样报错。类型放在哪一层，说明它属于哪一层；被下层引用的类型应该挪到 `types/`

分层规则的名字形如 `components-not-to-api`，意思是「components 不能引用 api」。完整的规则名可以用 `ruleNames('vue')` 查看。

装了 `@ruleo/cli` 的项目里，`pnpm ruleo info layers` 给出的就是这张表，按项目实际生效的配置算（改了源码目录、关了规则都算进去），还会标出每个目录建了没有，见 [ruleo 的命令](/cli/reference#info)。

## Vue 特有的约束 {#vue}

页面目录按约定式路由（[vue-router 5 内置的文件路由](https://router.vuejs.org/file-based-routing/)，原 unplugin-vue-router）组织：`views/`、`pages/` 下**不在 `components/` 目录里的 `.vue` 都是页面**，一个文件对应一个访问路径；页面拆出来的组件放在页面旁边的 `components/` 目录里，由页面的 `index.vue` 拼起来：

```
pages/
  index.vue                  → /
  user/
    index.vue                → /user
    about.vue                → /user/about
    [id].vue                 → /user/:id
    components/              不生成路由，user 下的页面都能用
      Header.vue
      ProfileCard.vue
```

路由插件默认把目录下所有 `.vue` 都生成为页面，`components/` 要排除，否则 `pages/user/components/Header.vue` 会多出一个 `/user/components/Header` 页面。用 `@ruleo/vite-config` 的 [`conventions({ fileRoutes: true })`](/reference/vite/conventions#file-routes) 时已经排除了；自己写 `VueRouter()` 时要加上：

```ts
// import VueRouter from 'vue-router/vite'
VueRouter({ exclude: ['**/components/**'] })
```

手写路由表（`router/` 里 import 页面）也适用下面两条规则，只是页面路径由路由表决定。

### `views-only-in-router` {#views-only-in-router}

**页面文件只能出现在路由表里，不能被其他文件 import。**

约定式路由时页面由插件加载，代码里不会 import 页面；手写路由时只有 `router/` 引用页面。所以一个页面文件被别的文件 import，说明它其实是某个页面的组成部分，只是放错了位置，而且约定式路由还会把它生成为一个多余的页面。下面几种都会报错：

```
pages/user/index.vue   → pages/user/Header.vue     Header.vue 不在 components/ 里，它是页面
pages/user/index.vue   → pages/user/about.vue      页面引用页面
pages/user/components/ProfileCard.vue → pages/user/index.vue
App.vue                → pages/user/index.vue
```

只引用类型（`import type`）不受限制。`components/`、`composables/` 等引用页面已经由分层规则报错，这条规则不重复报。

**怎么改**，按情况选一种：

- 它是某个页面拆出来的一部分 → 挪进那个页面旁边的 `components/`，比如 `pages/user/components/Header.vue`
- 页面还要当弹窗、抽屉用 → 把内容抽成 `src/components/UserDetail.vue`，页面和弹窗都引用它

个别文件暂时改不了，可以先放过它：`'views-only-in-router': { exclude: { from: ['^src/App\\.vue$'] } }`，见 [定制规则：给规则加例外](/guide/depcheck/customize#exclude)。

### `views-not-to-other-views` {#views-not-to-other-views}

**不同的页面目录之间不能互相引用。**

页面目录里的东西（拆出来的组件、页面自己的工具函数）通常带着只在这组页面里才成立的前提：用 `useRoute()` 读路由参数、页面级的数据请求、只适合这个页面的样式。拿到另一组页面里用，这些前提会被悄悄带过去。

「同一组页面」按 `views/`、`pages/` 下的**第一级名字**划分，同一组里可以随便引用：

```
pages/
  user.vue               ┐
  user/                  │ 同一组：user/ 下所有页面都能用 user/components/，
    index.vue            │ 子目录 user/settings/ 里的页面也能用
    components/          │
    settings/            │
      index.vue          ┘
  order/
    components/          ← 和 user/ 不是一组，互相引用会报错
```

只引用类型（`import type`）不受限制。第一级名字带正则符号的目录（约定式路由的 `(admin)/` 这类路由分组、`[id].vue` 这类动态参数）不做这项检查：dependency-cruiser 会把目录名原样拼进正则，`(admin)` 会被当成正则分组。

**怎么改**：多个页面目录都要用的组件挪到 `src/components/`，逻辑挪到 `composables/` 或 `utils/`。

### `logic-not-to-vue` 和 `no-vue-in-logic-layers`

**`.vue` 文件只属于 UI 层**（views、components）。这两条规则从两个方向保证这一点：

- `logic-not-to-vue`：composables、stores、api、types、utils 不能引用任何 `.vue` 文件，包括 `App.vue`
- `no-vue-in-logic-layers`：`.vue` 文件不能放在上面这几个目录里。只看文件放在哪，还没人引用的也报；要放过的文件写在 `exclude.to` 里

逻辑层保持纯 TS，才能在不渲染组件的情况下测试，也不会和某个具体的组件绑在一起。

**怎么改**：组件挪到 `components/`，页面挪到 `views/`。逻辑层需要「打开一个弹窗」这类能力时，不要 import 弹窗组件，而是返回状态和方法，让组件根据状态渲染：

```ts
// composables/useConfirm.ts
import { ref } from 'vue'

export function useConfirm() {
  const visible = ref(false)
  return { visible, open: () => (visible.value = true) }
}
```

### `http-client-only-in-api`

**请求库只能在 `api/` 和 `utils/http` 里使用。** 包括 axios、ofetch、ky、redaxios、wretch、up-fetch、alova。

请求统一经过 `api/`，接口地址、请求头、错误处理、DTO 到领域模型的转换就都只有一处。散落在组件和 composables 里的 `axios.get`，后端一改接口就要满世界找。

`utils/http.ts`（或 `utils/http/` 目录）留给封装请求客户端用，比如创建带拦截器的 axios 实例。

只引用类型不受限制，比如在 composables 里处理错误时 `import type { AxiosError } from 'axios'`。

请求封装放在别的目录（比如 `src/services/`）时，加一个例外：`'http-client-only-in-api': { exclude: { from: ['^src/services/'] } }`。

请求封装做成了本地 workspace 包、写了 [`httpPackage`](#http-package-only-in-api) 时，这条规则改为：**请求库只能在请求包里使用**，应用代码（源码目录下的所有文件，包括 `api/` 和 `utils/http`）一律不能直接引用。请求包缺少的机制（比如上传进度）加到包里，不要在应用里绕过它。

**怎么改**：在 `api/` 里写一个请求函数，原来的地方改为调用它：

```ts
// api/user.ts
import type { User } from '@/types/user'

import { http } from '@/utils/http'

interface UserDto {
  user_id: string
  nick_name: string
}

export async function fetchUser(id: string): Promise<User> {
  const { data } = await http.get<UserDto>(`/users/${id}`)
  return { id: data.user_id, name: data.nick_name }
}
```

### `http-package-only-in-api` {#http-package-only-in-api}

**应用里只有 `api/` 能引用请求包。** 只在写了 `httpPackage`（请求包的目录）时生效，`create-ruleo` 生成的项目就是这样（请求层是 `packages/http`，见 [架构决策：请求层](/design/decisions/http-layer)）：

```ts
// .dependency-cruiser.ts
export default defineConfig({ framework: 'vue', httpPackage: 'packages/http' })
```

请求的配置（地址前缀、token、解包后端的响应格式）只在 `api/` 里出现一次：`api/http.ts` 用请求包创建本项目的实例，其他接口函数用这个实例发请求。其他层要用的请求相关的东西（判断错误的 `isRequestError`、TanStack Query 的重试判断 `shouldRetry`），由 `api/http.ts` 导出，入口 `main.ts` 也从这里拿。

请求包经 workspace 的符号链接解析到包的真实目录（`packages/http/src/index.ts`），不在 `node_modules` 下，所以这条规则按 `httpPackage` 写的目录匹配。前提是请求包是 workspace 包、`options` 里没有打开 `preserveSymlinks`：否则解析结果在 `node_modules/@local/http/` 下，这条规则拦不住，也不会报错。只引用类型不受限制，比如 `import type { RequestError } from '@local/http'`。

**怎么改**：

```ts
// composables/useUser.ts
import { isRequestError } from '@local/http' // [!code --]
import { isRequestError } from '@/api/http' // [!code ++]
```

`httpPackage` 写的是目录（相对运行 depcruise 的目录），不是包名；写成 `'@local/http'` 会直接报错。

### `query-only-in-composables`

**TanStack Query（`@tanstack/vue-query`）只能在 `composables/` 里使用。** 服务端数据统一封装成 `useXxx`，组件和页面只拿结果，查询的 key、缓存时间、失效都集中在一处。

入口 `main.ts`、`App.vue`（源码目录第一级的文件）也可以用：它们要安装 `VueQueryPlugin`、放开发工具。只引用类型不受限制。

**怎么改**：把 `useQuery` / `useMutation` 挪进 `composables/useXxx.ts`，原来的地方调用它。Pinia store 里需要接口数据时，直接在 action 里调用 `api/` 的请求函数，不要在 store 里用 vue-query。
