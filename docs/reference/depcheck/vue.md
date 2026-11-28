# Vue 预设

`defineConfig({ framework: 'vue' })` 会开启下面全部 22 条规则，分成五组：

| 分组                          | 规则数 | 管什么                                                 |
| ----------------------------- | ------ | ------------------------------------------------------ |
| [分层](#layers)               | 8      | 各个目录之间，依赖只能从上往下                         |
| [Vue 特有的约束](#vue)        | 5      | 页面之间、`.vue` 文件的位置、请求库和 Query 的使用范围 |
| [循环依赖](./common#circular) | 1      | 不能出现 A → B → A 这样的环                            |
| [依赖卫生](./common#hygiene)  | 5      | 包要声明、路径能解析、不引用开发依赖和测试文件         |
| [接口 mock](./common#mocks)   | 3      | `src/mocks/` 和业务代码互不越界                        |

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

| 目录                     | 放什么                            | 可以引用                                           | 不能引用                                      |
| ------------------------ | --------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| `router/`                | 路由表                            | 下面所有层                                         | —                                             |
| `views/`、`pages/`       | 页面，组合组件和逻辑              | components、composables、stores、api、types、utils | router；[其他页面](#views-not-to-other-views) |
| `components/`            | 可复用的组件，数据通过 props 传入 | composables、stores、types、utils                  | views、router、**api**                        |
| `composables/`、`hooks/` | 组合式函数，业务逻辑              | stores、api、types、utils                          | views、router、components                     |
| `stores/`                | Pinia store                       | api、types、utils                                  | views、router、components、composables        |
| `api/`                   | 请求函数，DTO → 领域模型的转换    | types、utils                                       | 其余所有层                                    |
| `utils/`                 | 纯函数                            | types                                              | 其余所有层                                    |
| `types/`                 | 领域模型的类型                    | —                                                  | 其余所有层                                    |

几点说明：

- **目录名有两种写法**：`views/` 和 `pages/` 都算页面层（create-vue 的叫法是 `views`），`composables/` 和 `hooks/` 都算逻辑层。同一个项目里两种都有也没关系
- **不在表里的目录不受约束**：`assets/`、`layouts/`、`plugins/`、`directives/` 等，以及 `src/` 根目录下的文件（`main.ts`、`App.vue`）
- **组件不能直接调用 api**，要经过 composables 或 store。这样请求、缓存、加载状态都集中在逻辑层，组件只管展示
- **store 可以调用 api**：Pinia 在 action 里发请求是 Vue 社区的常见写法。服务端数据仍然推荐在 composables 里用 `@tanstack/vue-query` 管理，原因见 [架构决策：状态管理](/design/decisions/state)
- **类型引用也算**：`import type { User } from '@/views/...'` 越层同样报错。类型放在哪一层，说明它属于哪一层；被下层引用的类型应该挪到 `types/`

分层规则的名字形如 `components-not-to-api`，意思是「components 不能引用 api」。完整的规则名可以用 `ruleNames('vue')` 查看。

## Vue 特有的约束 {#vue}

### `views-not-to-other-views` {#views-not-to-other-views}

**不同的页面之间不能互相引用。**

页面通常带着只在「作为页面」时才成立的东西：用 `useRoute()` 读路由参数、页面级的数据请求、`onBeforeRouteLeave` 这样的路由守卫。把页面 A 嵌进页面 B，这些前提会被悄悄带进去：A 依赖的路由参数，在 B 的路由下根本不存在。

「同一个页面」按 `views/` 下的**第一级名字**划分，同一组里可以随便引用：

```
views/
  Home.vue               ┐
  Home/                  │ 同一组：Home.vue 可以引用 Home/ 下的文件
    Header.vue           ┘
  order/                 ┐
    List.vue             │ 同一组：同一业务的页面可以互相引用
    Detail.vue           ┘
  user/
    Profile.vue          ← 和 order/ 不是一组，互相引用会报错
```

只引用类型（`import type`）不受限制。

**怎么改**，按情况选一种：

- 同一业务的几个页面要互相引用 → 放进同一个目录，比如 `views/order/`
- 页面还要当弹窗、抽屉用 → 把内容抽成 `components/OrderDetail.vue`，页面和弹窗都引用它
- 多个业务共用的部分 → 抽到 `components/`、`composables/` 或 `utils/`

个别历史页面暂时改不了，可以先放过它：`'views-not-to-other-views': { exclude: { from: ['^src/views/LegacyReport\\.vue$'] } }`，见 [定制规则：给规则加例外](/guide/depcheck/customize#exclude)。

### `logic-not-to-vue` 和 `no-vue-in-logic-layers`

**`.vue` 文件只属于 UI 层**（views、components）。这两条规则从两个方向保证这一点：

- `logic-not-to-vue`：composables、stores、api、types、utils 不能引用任何 `.vue` 文件，包括 `App.vue`
- `no-vue-in-logic-layers`：`.vue` 文件不能放在上面这几个目录里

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

### `query-only-in-composables`

**TanStack Query（`@tanstack/vue-query`）只能在 `composables/` 里使用。** 服务端数据统一封装成 `useXxx`，组件和页面只拿结果，查询的 key、缓存时间、失效都集中在一处。

入口 `main.ts`、`App.vue`（源码目录第一级的文件）也可以用：它们要安装 `VueQueryPlugin`、放开发工具。只引用类型不受限制。

**怎么改**：把 `useQuery` / `useMutation` 挪进 `composables/useXxx.ts`，原来的地方调用它。Pinia store 里需要接口数据时，直接在 action 里调用 `api/` 的请求函数，不要在 store 里用 vue-query。
