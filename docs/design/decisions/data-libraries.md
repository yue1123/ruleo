# 模板的数据请求和工具库：TanStack Query、MSW、es-toolkit

- 状态：已采纳
- 日期：2026-11-25

## 背景

[状态管理](./state) 的决策定了服务端数据用 TanStack Query，但模板里没有装它，只在依赖检查的报错文字里推荐。agent 在生成的项目里写第一个接口时，要自己决定用什么请求库、怎么 mock 后端、工具函数从哪来，每次的选择都可能不一样：这次手写 `debounce`，下次装 lodash，再下次装 lodash-es。

后端接口通常比前端晚就绪，测试也不能依赖真实接口，所以 mock 是每个项目都会遇到的事。

## 决策

模板固定使用三个库，同一件事不引入第二个：

| 库                                                            | 做什么                       | 怎么接进模板                                                                                       |
| ------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| TanStack Query（`@tanstack/vue-query`，React 用 react-query） | 服务端数据的请求、缓存、失效 | 入口安装插件；`App.vue` 放开发工具 `@tanstack/vue-query-devtools`                                  |
| MSW                                                           | 开发和测试时模拟接口         | 模板仓库的 `msw` 层：`src/mocks/`（handlers + 浏览器用的 worker + 测试用的 server）、`.env` 的开关 |
| es-toolkit                                                    | 原生 API 没有的工具函数      | 只是一个依赖，靠 lint 拦下同类库                                                                   |

用工具把用法固定下来，而不是只写在文档里：

- **ESLint**（`@ruleo/eslint-config`）
  - `tanstackQuery: true` 开启 `@tanstack/eslint-plugin-query` 的 recommended 规则，比如 `queryFn` 用到的变量没写进 `queryKey`
  - 默认用 `no-restricted-imports` 拦下 lodash、lodash-es、underscore、ramda 和 `es-toolkit/compat`，报错提示改用 es-toolkit
- **依赖检查**（`@ruleo/depcruise-config`，Vue / React 预设都有）
  - `query-only-in-composables`（React 是 `query-only-in-hooks`）：TanStack Query 只在逻辑层用，入口和 `App` 除外
  - `not-to-mocks`：业务代码不能引用 `src/mocks/`，入口文件和测试除外
  - `mocks-only-dynamic-in-entry`：入口文件只能动态 `import()` `src/mocks/`，静态引用（包括 `import type`）会把 mock 打进生产包
  - `msw-only-in-mocks`：msw 只在 `src/mocks/` 和测试里用
  - `mocks-only-to-api-types-utils`：mock 只能引用 api（DTO 类型）、types、utils
  - `src/mocks/` 内置不报 `not-to-dev-dep`（msw 是开发依赖）和 `no-unused-files`（测试用的 server 只被 test-setup 引用）
- **测试**：test-setup 里 `server.listen({ onUnhandledFrame: 'error' })`，测试里没写 mock 的请求直接失败

MSW 的接法：

- 用 MSW 3 自带的 Vite 插件 `msw/vite` 的 `worker-only` 模式，dev 时由插件提供 worker 脚本，项目里不用提交 `public/mockServiceWorker.js`
- 插件设成只在 dev 时生效（`apply: 'serve'`）：这个模式在 build 时也会把 worker 脚本写进 `dist/`，生产环境用不到
- 入口文件在 `import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCK` 时动态加载 `mocks/browser`，用稳定的 `setupWorker` 启动；生产构建里没有 mock 的代码
- `VITE_ENABLE_MOCK` 写在 `.env`（`false`）和 `.env.development`（`true`），类型由 `@ruleo/vite-config` 生成为 `boolean`

`apps/vue-playground` 里有完整的演示（`src/pages/users/`）：搜索框防抖、带 mock 的列表和新增、开发工具、用 MSW 的组件测试。

## 原因

**为什么固定而不是让使用者选**：这三个都是业务代码里天天用的东西。可选意味着 agent 每次都要先判断项目用的是哪个，判断错了就会混用。按 [创建项目](./create) 的原则，创建时只问业务选择；请求缓存、mock、工具函数没有业务差异，固定下来。

**TanStack Query**：已在 [状态管理](./state) 里决定。Vue 项目里 Pinia store 仍然可以调用 api（见那篇的补充），只是 store 里不能用 vue-query，服务端数据推荐放在 composables。

**MSW**：在网络层拦截，业务代码照常调用 `fetch`，不知道有 mock；同一份 handlers 开发和测试都能用。备选的 vite-plugin-mock 之类在开发服务器里拦截，测试里用不了；在 api 层判断「是不是 mock 模式」会把假数据混进业务代码。

- 不用 `msw/vite` 的默认 `auto` 模式：它依赖 `msw/experimental` 里的 `defineNetwork`，名字就写明是实验性的
- 不用传统的 `msw init public/`：要提交一个 worker 文件，升级 msw 后还要记得同步

**es-toolkit**：比 lodash 小、快，自带类型，只用 ES 模块。`es-toolkit/compat` 是为了逐步替换 lodash 而做的兼容层（行为和 lodash 完全一致，体积和性能都不如主入口），新代码不需要，一并拦下。

**`@tanstack/eslint-plugin-query` 做成开关**：和 `tailwind` 一样，不用 TanStack Query 的项目（工具库、组件库）不需要它。插件只看 import 的模块名，不依赖装没装这个包。

## 代价与约束

- `@tanstack/vue-query` 依赖的 vue-demi 带安装脚本（按装的 Vue 版本切换 `lib/`），按 [供应链防护](./supply-chain) 的规则要明确处理。包里默认就是 Vue 3 版本，脚本不运行结果一样，所以写进了 `ignoredBuiltDependencies`
- recommended 里的 `no-void-query-fn` 需要类型信息（typescript-eslint 的 projectService），本包没有开类型感知的 lint，所以关掉；`stable-query-client`、`no-unstable-deps` 只对 React 生效
- 使用方在自己的配置里写了 `no-restricted-imports` 时，会整条替换掉内置的列表（ESLint 规则的选项不合并），要自己带上 lodash 那几项
- `@ruleo/depcruise-config` 的解析条件加了 `types`：msw 的 `msw/browser` 写了 `"node": null`、`msw/node` 写了 `"browser": null`，只按 node / browser 选总有一个解析不到
- MSW 3 是 2026-09 才发布的大版本，`msw/vite` 的行为（尤其 `worker-only` 在 build 时输出脚本）可能还会变，升级时看 changelog
