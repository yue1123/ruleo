# 请求层：项目内的本地包 packages/http

- 状态：已采纳
- 日期：2026-12-08（2026-12-25 修订：加上带进度的上传，提示文案由应用翻译，见[修订记录](#修订记录)）

## 背景

[数据请求和工具库](./data-libraries) 定了请求的缓存用 TanStack Query、接口 mock 用 MSW，但「怎么发请求」没有定：模板里没有请求客户端，agent 写第一个接口时要自己决定用 `fetch` 还是装一个库、超时怎么设、错误怎么分类、token 和 401 放在哪。每个项目、甚至每个接口的写法都可能不一样，全局的错误提示和重试也没法统一判断。

约束：

- 后端的响应格式（是否统一返回 `{ code, message, data }`）、token 从哪来、401 之后做什么，每个项目都不一样
- 请求层要被 agent 读懂、在需要时改：它是业务代码天天调用的东西，不能是黑盒
- 应用里请求只从 api 层发出（[应用分层](./layering)），这一点要由工具检查，而不是只写在文档里

## 决策

模板仓库新增 `http` 层：生成的项目里，请求层是一个**项目内的本地 workspace 包** `packages/http`（包名 `@local/http`），基于 [ky](https://github.com/sindresorhus/ky)。

```
my-app/                  根目录仍然是 Vue 应用
├── pnpm-workspace.yaml  packages: ['packages/*']
├── package.json         dependencies: { "@local/http": "workspace:*" }（不直接依赖 ky）
├── src/api/http.ts      本项目的请求实例：地址前缀、token、401、解包都写在这里
└── packages/http/       请求层：只放机制，有自己的 package.json、tsconfig、eslint 配置和测试
```

包里**只放机制**，项目相关的内容都由应用注入：

| 包提供                                                                                  | 应用注入（`src/api/http.ts`、`main.ts`）                                        |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `createHttp(options)`：`ky.create` 生成实例，默认超时 15 秒、`retry: 0`                 | `prefix`（接口地址前缀）和其他 ky 选项                                          |
| `RequestError`：`kind` 区分 network / timeout / aborted / http / business / parse       | `unwrap`：后端统一返回 `{ code, message, data }` 时的解包函数                   |
| `toRequestError`：把 ky 的 HTTPError / TimeoutError / NetworkError、AbortError 等转过来 | `getToken`：取 token                                                            |
| 401 回调、错误上报回调的调用时机                                                        | `onUnauthorized`（跳登录页，要用 router，在 `main.ts` 注入）、`onError`（上报） |
| `createUpload(http)`：带进度的上传，只发一个请求                                        | 分片、并发、暂停、重试、断点续传（`composables/`）                              |
| `shouldRetry`：给 TanStack Query 的 retry 判断，只重试 network 和 5xx，最多 2 次        | QueryClient 的默认值、全局错误提示（`main.ts`）                                 |

接口函数的写法保持 ky 原生：`http.get('users', { signal }).json<User[]>()`，没有另外发明签名不同的 `request` 函数。

用工具把边界固定下来：

- **依赖检查**：`.dependency-cruiser.ts` 写 `httpPackage: 'packages/http'`，`@ruleo/depcruise-config` 随之收紧两条规则：请求库（ky、axios 等）只能在请求包里用，应用代码一律不能直接引用（`http-client-only-in-api`）；应用里只有 api 层能引用请求包（`http-package-only-in-api`），其他层要用的 `isRequestError`、`shouldRetry` 由 `src/api/http.ts` 导出。见 [Vue 预设](/reference/depcheck/vue#http-package-only-in-api)
- **`pnpm verify` 覆盖整个项目**：typecheck 和 test 用 `pnpm -r --include-workspace-root …` 跑根目录和 `packages/` 下各包自己的脚本（根目录的 `typecheck` / `test` 只查应用本身，这样 Git hooks 按包选的时候每个包只查一次）；`pnpm lint` 从根目录跑，ESLint 10 按文件找最近的 `eslint.config.ts`，包里的文件用包自己的配置
- **Git hooks**：`@ruleo/lefthook-config` 的 typecheck 认出「根目录的 `dependencies` 用 `workspace:` 依赖子包」的结构，根目录的改动按根目录这个包检查，请求包改动时根目录也作为依赖方检查

## 原因

**为什么是本地 workspace 包，而不是 `src/` 里的一个目录**：

- 边界清楚：包有自己的 `package.json` 和入口，应用只能经 `@local/http` 用它公开的东西；放在 `src/utils/http/` 里，任何文件都能伸手进去引用内部实现
- 依赖隔离：ky 只写在包的 `package.json` 里，应用的 `package.json` 里没有它。在应用里写 `import ky from 'ky'` 直接解析失败，加上依赖检查的规则，绕不过去
- 机制有自己的测试：包里用 MSW（node）覆盖超时、401、网络错误、4xx / 5xx、业务错误解包、取消、重试判断，测试就是这个包的用法说明

**为什么不是 ruleo 发布的 npm 包**（比如 `@ruleo/http`）：请求层是业务代码天天调用、常常要按项目微调的东西（换 token 的写法、处理某个后端的特殊响应）。做成 npm 包，agent 在 `node_modules` 里看到的是构建产物，想改只能提需求等发版。代码随模板复制进项目，项目和 agent 都可以直接读、直接改；代价是不随 ruleo 升级，这里有意接受（见下面的代价）。

**包里只放机制**：baseURL、响应格式、token、401 之后的行为、错误提示的组件，每个项目都不同。写进包里就得加开关，越加越像一个框架；由应用注入，包保持小，模板生成的项目第一天就能用。

**包名 `@local/http`**：CLI 生成项目时只改根目录 `package.json` 的 `name`，子包的名字要和项目名无关，模板里 `"@local/http": "workspace:*"` 才能写死。`@local` 这个 scope 一看就知道是本地包、不是从 npm 装的；不用 `@ruleo/*`，那是 ruleo 发布的共享包（`minimumReleaseAgeExclude` 也按它放行）；不用 `@app/*`，以后有了多个应用时会被误解成某个应用。`workspace:` 协议在 workspace 里找不到这个包时直接报错，不会去 npm 上找同名包。

**为什么是 ky**：基于 fetch，和 MSW、AbortSignal（TanStack Query 的 `queryFn` 会传 `signal`）直接配合；超时、hooks、分开的错误类型（HTTPError / TimeoutError / NetworkError）都是现成的，包里只要把它们归成 `kind`；`.json<T>()` 的写法也比 axios 的 `response.data` 少一层。axios 默认走 XMLHttpRequest，体积也大得多，对只在浏览器里跑的单页应用没有额外的好处。

**重试只在 TanStack Query**：两处都重试时次数相乘（ky 重试 2 次 × Query 重试 3 次 = 12 次请求），也说不清该在哪一层看重试状态。Query 知道查询是否还被需要（组件卸载后不再重试）、在开发工具里能看到失败次数，所以 ky 的 `retry` 固定为 0。修改（mutation）不是幂等的，不重试。

**错误分类用 `kind`，不用错误类的继承**：全局提示、重试判断、组件里的空状态都只关心「是哪一类失败」，一个字段比 `instanceof` 一串类好判断，也不依赖 ky 的错误类（换请求库时调用方不用改）。

**401 回调和 token 由 `main.ts` 注入**：跳转登录页要用 router，token 多半在 Pinia store 里，api 层按分层规则不能引用它们。`src/api/http.ts` 留一个 `setHttpHandlers`，入口文件把这两件事接上。

**以后有第二个应用时**（如管理端）：根目录的应用挪到 `apps/web/`，`packages/http` 原样留下，两个应用都用 `workspace:*` 引用它。现在不提前建 `apps/`：只有一个应用时，根目录就是应用最简单，生成的项目和单包项目的用法一样。

## 代价与约束

- **不随 ruleo 升级**：请求层的代码复制进项目后由项目自己维护。ruleo 改了模板里的请求层，已经生成的项目不会自动拿到，要手动对照
- **根目录变成了 pnpm workspace 的根**：`pnpm-workspace.yaml` 多了 `packages` 字段；`verify` 要显式用 `pnpm -r --include-workspace-root`，子包才会被检查；子包的检查工具（tsc、vitest、ESLint）和测试用的 msw 用根目录装的那一份（pnpm 把根目录的 `node_modules/.bin` 加进子包脚本的 PATH，模块也能沿目录往上找到），子包的 `package.json` 只声明运行时依赖 ky
- **只有 Vue 模板**：React 预设的依赖检查同样支持 `httpPackage`，但还没有 React 模板
- **`fetch` 还能直接调用**：依赖检查只管 import，代码里直接写 `fetch('/api/users')` 拦不住。ESLint 的 `no-restricted-globals` 能拦，但不能按 `vue: true` 开启（文档站、playground/vue 都有合法的 `fetch`），要另加选项，还没有做
- **ky 2 刚发布不久**（`prefixUrl` 改名为 `prefix`、新增 `NetworkError`），升级时看 changelog；包里的测试覆盖了依赖 ky 行为的地方（哪些错误经过 `beforeError`、`parseJson` 在什么时候被调用）

## 修订记录

### 2026-12-25：带进度的上传 {#upload}

原先规定只用 `http` 发请求，没说上传进度怎么做，agent 就用了 ky 的 `onUploadProgress`。它靠流式请求体计算进度，Chromium 只允许在 HTTP/2 以上这样发，HTTP/1.1 下请求直接失败。jsdom 和 MSW 都测不出来，要接上真后端才会坏：实测 10 个由 agent 写的上传页里 8 个用了它，HTTP/1.1 下没有一个完全正常。

- **`createUpload(http)` 返回 `upload(url, options)`**，用法和 `http.post()` 一样，多一个 `onProgress`
- **只换「怎么发」这一步**：ky 有 `fetch` 选项，`upload` 传进去一个用 `XMLHttpRequest` 实现的。地址前缀、token、401、解包、超时、取消、错误类型都由传入的 `http` 处理，没有第二套实现，返回值也同样是 ky 的 `ResponsePromise`
- **不做分片、并发、暂停、重试、断点续传**：上传的业务差别很大，写进来就要加开关，越加越死。等几个项目写出了同样的逻辑再考虑抽出来
- **默认不限时长**：大文件传几分钟很正常，要限时的自己写 `timeout`
- **直传云存储用 `createUpload(createHttp())`**：不带配置的实例没有 token、不解包，所以不需要「关掉 token」「关掉解包」这类选项
- **`http` 遇到 `onUploadProgress` 直接报错**，写明改用 `upload`。没有做成 ESLint 规则：axios 也有同名的选项，而且它用 `XMLHttpRequest`，是正常的；放在共享配置里会误报

考虑过的替代方案：所有环境都上 HTTP/2（前端管不到每个项目的服务器）、传完一片加一次进度（小文件会跳着走）、用 axios 或 Uppy（多一个请求库，错误和 token 要再写一套）。云厂商的 SDK 有自己的发送方式，确实要用时放在 `api/` 层。

### 2026-12-25：提示文案由应用翻译 {#messages}

`RequestError` 的默认 `message` 原先是中文提示，`main.ts` 直接拿来显示，应用切到英文后提示仍是中文。包里只放机制，不该有界面文案：默认 `message` 改成给日志和错误上报看的简短英文（`HTTP 503`、`Request timed out`），给用户看的由模板的 `src/composables/error-message.ts` 按 `kind` 从语言文件里取。`business` 不变，显示后端给的提示。

### 2026-12-26：应用里只留最小的实例 {#lean}

模板的 `src/api/http.ts` 只剩地址前缀，`main.ts` 只剩查询的重试。token、401、解包、错误提示、上传都是 `packages/http` 已经支持的，但每个项目不一样，预先接好的那一版多半要改掉。写法放在项目的 `docs/http.md`。包本身不变，测试从 `src/` 挪到 `test/`。
