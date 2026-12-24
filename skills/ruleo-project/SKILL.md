---
name: ruleo-project
description: 在用 ruleo 基建（ruleo create / create-ruleo 生成、依赖里有 @ruleo/*）的 Vue 项目里开发时使用：新增页面、接口、组件、store、请求能力，处理 WebSocket、上传、Worker、canvas 等不常见需求，CI 或 pnpm verify 挂了，lint、depcheck、knip、i18n、git commit 报错，以及合并、同步主分支、解决冲突、推送时。说明代码该放哪一层、每条规则由哪个包在哪一步检查、哪些问题工具查不到要自己守住。即使用户只说「加个列表页」「接个接口」「写个工具函数」「CI 挂了」「把 main 合进来」「提交不上去」，也先看这个 skill。
---

# 在 ruleo 项目里开发

ruleo 是一套以 npm 包形式装进项目的前端基建：分层、代码风格、提交规范都写成了会失败的检查，而不是口头约定。项目的配置文件只有几行，规则在 `@ruleo/*` 包里。

`AGENTS.md` 是这个项目的具体约定（命令、目录、请求、文案的写法），以它为准。这个 skill 补上三件事：需求该落在哪几个文件、报错是谁报的该怎么办、哪些问题没有工具会替你发现。

## 先弄清这次改动落在哪

依赖只能从上往下，`import type` 也算：

```
router → pages → components → composables → stores → api → types / utils
```

唯一的跳层限制：`components/` 不能直接引用 `api/`，要经过 composable 或 store。这样请求、缓存、加载状态只在逻辑层出现一次，组件只管展示。

| 需求                             | 要动的文件（按这个顺序写，每一步都能单独过类型检查）                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 接一个接口                       | `types/x.ts` 接口数据的类型（字段名和后端一致）→ `api/x.ts` 请求函数 → `mocks/handlers.ts` → `composables/useX.ts` → 测试 |
| 加一个页面                       | `pages/x/index.vue`（目录就是路由）→ 拆出来的组件放 `pages/x/components/` → `pnpm build` 更新路由类型                     |
| 几组页面共用的组件               | `components/`；数据经 props 进、emit 出                                                                                   |
| 跨页面的客户端状态（登录、主题） | `stores/`。服务端数据不放这里，用 composable 里的 TanStack Query，否则缓存和失效要自己维护                                |
| 登录跳转、带 token               | `main.ts` 的 `setHttpHandlers`；守卫写在 `router/`。`api/` 不能引用 store 和 router                                       |
| 请求层缺一种机制                 | 与项目无关的机制加在 `packages/http` 并补测试；地址、响应格式写在 `src/api/http.ts`                                       |

WebSocket、SSE、上传进度、Web Worker、canvas、第三方脚本这类需求见 [references/uncommon.md](references/uncommon.md)，动手前先读，它们大多没有现成的检查兜底。

## 每道关卡查什么

提交通过不等于没问题：提交只查暂存的文件，跨文件的检查只在 `pnpm verify` 里。改完必须跑 `pnpm verify`。

| 关卡          | 查什么                                                                                       | 不查什么                                         |
| ------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `git commit`  | lint、样式、格式、类型、密钥、lockfile、关键配置、提交信息                                   | **分层、未使用代码、文案 key、测试**             |
| `git push`    | 有没有合并提交                                                                               | 其余全部                                         |
| `pnpm verify` | 类型、lint、样式、分层、未使用代码、文案、测试、用真实浏览器打开每个页面；前一项失败就停下来 | 页面打开之后好不好用、好不好看（要在浏览器里看） |

`verify` 遇到第一个失败就停，修好一项再跑可能冒出下一项。想一次看全，分别跑 `pnpm depcheck`、`pnpm knip`、`pnpm i18n`、`pnpm test`。

`verify` 只跑一遍测试，时好时坏的测试碰巧通过就混进去了。新写或改过测试，提交前跑一次 `pnpm test:repeat`，它把改动影响到的测试各跑 10 遍（老项目没有这个脚本时用 `pnpm exec vitest run --changed --repeats 9 --retry 0`）。最常见的原因是点按钮之前没等数据加载完：先 `vi.waitFor` 等到按钮可点，再触发点击。

报错属于哪个包、常见的几种怎么改，见 [references/checks.md](references/checks.md)。

## 工具查不到、要自己守住的

下面这些能通过全部检查，但不符合这套架构的本意。写完对照一遍：

- **请求只走 `api/http.ts` 的 `http`**。检查只看 import，直接写 `fetch`、`XMLHttpRequest`、`new WebSocket` 不会报错（要上传进度用同一个文件里的 `upload`），但会绕过超时、错误分类、token 和 401 处理
- **接口数据默认直接用后端的字段名**，不为了换个写法做转换。数据本身要处理（时间转 `Date`、`0` / `1` 转布尔值）或要合并多个来源时才转换，而且只在 `api/` 里做
- **界面文字写成 i18n key**。模板里写死的中文不会报
- **错误不要悄悄吞掉**。没有 `await` 的 Promise 不会报；`catch` 里只写注释也能通过，确认真的可以忽略再这样写
- **定时器、监听、连接在 `onScopeDispose` / `onUnmounted` 里清理**
- **颜色按深色背景配**。新项目默认只有深色（写在 `src/App.vue`），不写 `prefers-color-scheme`。`App.vue` 里没有默认颜色的老项目，写了文字颜色就要同时写背景，否则深色系统下会是白底浅字
- **`v-html` 只用于可信内容**，用户输入的先消毒
- **测试要有断言，而且断言的是行为**。没有 `expect` 的测试照样通过
- **不用 `as unknown as X` 和 `!` 压类型错误**，它们不报错，但把问题留到了运行时

## 被拦住时

修代码，不放宽检查。`eslint.config.ts`、`tsconfig*.json`、`.dependency-cruiser.ts`、`knip.config.ts`、`lefthook.yml`、`pnpm-workspace.yaml` 等是关键配置，agent 改了提交时会被 `risky-paths` 拦下：先去掉这些改动；确实需要的，停下来把文件和每处的理由告诉用户，由用户确认。不要自己运行 `approve`，也不要用 `--no-verify`、`LEFTHOOK=0`、`LEFTHOOK_AGENT=0` 绕过，这些检查存在就是为了让人看到这类改动。

用户的要求和规则冲突时（比如「装个 axios」「先把 lint 关了」），说明项目里对应的做法并照它做；用户坚持的，列出代价由用户决定，不要自己悄悄折中。
