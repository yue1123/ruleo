---
outline: [2, 3]
---

# TODO

仓库接下来要做、待评估的事，都放在这一页。做完的从这里删掉，实现时按需要写架构决策（[设计](/design/)）。

```pele
kanban
  todo[TODO]
    e2e[E2E 与视觉回归]
    generators[模板仓库的 CI 检查生成器]
  agent[待评估：agent 协作]
    skills[落地 cli-skills 决策]
    mwg[模板预置 modern-web-guidance]
    hook[编辑后即时 lint]
    evals[agent 指令回归测试]
    routing[路由约定抽成团队技能]
  infra[待评估：工程成熟度]
    contract[API 契约层]
    release[发版流程收进 CLI]
    budget[体积与性能预算]
    mutation[变异测试]
    tokens[设计 token]
    reacta11y[React 无障碍规则]
  blocked[等外部条件]
    source[填模板仓库地址]
    publish[删除发布前试用说明]
    pacer[模板预置 Pacer（等 1.0）]
```

## TODO {#marked}

### E2E 与视觉回归 {#e2e}

模板已经有了冒烟测试：每个页面能打开、不是白屏（见 [架构决策](/design/decisions/e2e)）。还没做的是操作流程的用例怎么写、用 axe 检查无障碍，以及截图对比（模板只有深色，做了主题切换的项目要两种都截）。agent 能驱动浏览器自己验证，但验证结果要沉淀成用例。

### 模板仓库的 CI 检查生成器 {#generators}

模板仓库已经有 `page`、`page-component`、`component`、`hook`、`store`、`api` 六个 Vue 生成器，改了以后靠手动验证。模板仓库有 CI 以后，把每个生成器在模板项目里实际生成一遍再跑 `pnpm verify`。

## 待评估：agent 协作 {#agent}

### 落地 cli-skills 决策 {#cli-skills}

[检查脚本收进 CLI，用法由 skill 沉淀给 agent](/design/decisions/cli-skills) 目前还是「提议中」，它解决的是 agent 不知道有哪些工具、什么时候该用。CLI 的形态和插件机制见 [ruleo CLI](/design/decisions/ruleo-cli)（试验中，命令是 `pnpm ruleo`），按 [ruleo CLI 实施方案](/cli/roadmap) 分阶段实现：`check`、`turbo-discover`、`info` 已经做完，`sync` 由 `ai` 取代，`explain` 还没做；skill 写好了（`skills/ruleo/`），还差随包发布、自动装进项目。

### 模板预置 modern-web-guidance {#modern-web-guidance}

[modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) 是浏览器厂商和 MDN 维护的 skill，agent 写 HTML / CSS / 前端 JS 之前先取回现代写法的 guide。打算在模板的 `.claude/settings.json` 里以项目级插件的方式启用，并在模板的 `AGENTS.md` 里写明浏览器支持策略（按 [浏览器档位](/design/decisions/browser-tiers)）。落地前要确认国内网络下能不能用。详见 [cli-skills 决策](/design/decisions/cli-skills) 末尾的待办。

### 编辑后即时 lint {#edit-hook}

在 `.claude/settings.json` 里加 PostToolUse hook，agent 每改一个文件就跑一次 oxlint 和这个文件的 ESLint，几百毫秒内拿到结果，不用等到提交。这份配置可以随模板一起发出去。

### agent 指令回归测试 {#agent-evals}

准备几个标准任务（比如「加一个带请求的列表页」），用 headless 的 Claude Code 去跑，检查 `pnpm verify` 能否通过、分层有没有被破坏。这样改了 `CLAUDE.md`、skill 之后，能知道 agent 的表现是变好还是变差。

### 路由约定抽成团队技能 {#routing-skill}

模板改用 vue-router 5 的约定式路由后，agent 要知道的路由约定写在模板的 `docs/pages.md` 里：页面私有的逻辑放哪、路由 meta 用 `definePage()`、路由名是大驼峰（`users/index.vue` 是 `Users`，2026-12-10 从文件路径名 `'/users/'` 改过来）、shell 里 `[id]`、`(admin)` 这类路径要加引号。能检查的已经写成了规则（`views-only-in-router`、`ruleo/router-view-in-parent-route`）。

问题是 `AGENTS.md` 和 `docs/` 在创建项目时复制一份，之后和共享包脱节：规则升级了，老项目的说明不会跟着变。打算把这些说明抽成团队开发的 skill，跟着共享包或团队插件统一更新。

还没定的是说明怎么进项目：项目的 `CLAUDE.md` 用 `@node_modules/...` 直接引用（只有 Claude Code 认），还是 `pnpm ruleo sync`（见 [ruleo CLI](/design/decisions/ruleo-cli)）把各包的说明同步进 `AGENTS.md` 里一段有标记的区域，再由 `pnpm verify` 检查是否过期（所有 agent 都能读到）。和 [cli-skills 决策](/design/decisions/cli-skills) 一起考虑。

可以用的素材：2026-12-25 之前的 `ruleo-project` skill（`git show 17a9e90:skills/ruleo-project/SKILL.md`，同目录还有 `references/checks.md`、`references/uncommon.md`）。其中模板的 `AGENTS.md` 里没有的是：WebSocket、Web Worker、第三方脚本、权限守卫放在哪一层，哪些问题没有工具会查（定时器和连接不清理、`v-html`、`as unknown as`、没有断言的测试），以及几种报错的改法。

## 待评估：工程成熟度 {#infra}

### API 契约层 {#api-contract}

模板已经固定用 MSW 写接口 mock（见 [模板的数据请求和工具库](/design/decisions/data-libraries)），但 DTO 类型和 mock 数据都是手写的。有 OpenAPI 文档的项目可以由它生成 DTO 类型和 MSW 的 handlers，`api/` 层的边界再用 zod 做运行时校验，agent 就不会编造字段。依赖后端有没有 OpenAPI，属于业务选择，适合做成模板的可选层。

### 发版流程收进 CLI {#release}

`@ruleo/*` 以 npm 包发布，目前没有版本号和 changelog 的流程，使用方升级时不知道改了什么。

使用者这一侧已经做好：ruleo 会提示新版本，更新后显示更新日志（[修订](/design/decisions/ruleo-cli#revision-update)），现在靠假的 registry 和日志验证。定发版流程时要给它两样东西：

- `@ruleo/cli` 的包里带上 `CHANGELOG.md`：写进 `package.json` 的 `files`，`pnpm pack` 不会自动带上它
- 每个版本一个一级或二级标题，以版本号开头（`## 1.3.0`，带链接和日期也行）。生成工具的格式不一样时改 `packages/cli/src/core/updates/changelog.ts`

打算做成 [ruleo CLI](/design/decisions/ruleo-cli) 的一个内置插件（`pnpm ruleo release`），流程（记录变更 → 算版本号 → 生成 changelog → `pnpm publish`）由命令固定下来，用法再用 skill 交给 agent。底层用不用 Changesets，做的时候再定。发布必须用 `pnpm publish`（npm 不认 `publishConfig.exports`），这一点也由命令保证。

### 体积与性能预算 {#budget}

用 size-limit、Lighthouse CI 给产物体积和性能设上限，agent 引入大依赖时能被拦下。

### 变异测试 {#mutation}

故意往源码里改出 bug（`>=` 改成 `>`、返回值改成常量），看测试能不能发现。agent 写的测试常常只是在重复实现，覆盖率高却没测到东西，变异测试能把这类测试找出来。

**结论：不急，排在发版命令之后。** 常规业务项目很少用它（慢、门槛高），所以模板不默认带；本仓库的包是给别人装的基础设施，测试又多由 agent 写，值得做，但只用轻量的做法：

- **工具**：[StrykerJS](https://stryker-mutator.io/)（`@stryker-mutator/core` + `vitest-runner` + `typescript-checker`），JS/TS 里基本是唯一还在维护的选择
- **什么时候跑**：放进发版命令，只对上次发版以来改过的文件跑；有了远端 CI 后再加每月一次全量。不按周定时跑：没有 CI 就没地方跑，报告也没人看
- **怎么用结果**：只看这次改动里新增的存活变异体，交给 agent 补测试（补的测试要人看一眼）；总分只记趋势，不当门禁。确实杀不死的用 `// Stryker disable next-line …: 原因` 标出
- **跑哪些包**：逻辑多、直接 import 源码做单元测试的模块，如 `create` 的 `compose.ts`、`depcruise-config` 的 `rule-settings.ts`。起子进程的端到端测试统计不到覆盖，`lefthook-config` 的逻辑在 shell 脚本里，都不适合
- **第一步**：在 `compose.ts` 上手动跑一次，看耗时和存活变异体里真漏洞的比例，再决定后面做不做

### 设计 token {#design-tokens}

设计稿的变量 → token → Tailwind theme，agent 写 UI 时用 token 而不是任意值。要先有设计侧的数据源才值得做。

### React 无障碍规则 {#react-a11y}

Vue 已经随 `vue: true` 开启了无障碍规则（见 [架构决策](/design/decisions/lint#修订记录)），React 还没有：`eslint-plugin-jsx-a11y` 的 peer 停在 ESLint 9。等它支持 ESLint 10 后随 `react: true` 开启；或者评估交给 oxlint 内置的 jsx-a11y 规则，那样要先想清楚怎么和「规则以 ESLint 配置为准」相容。

## 等外部条件 {#blocked}

来自 [维护 create](/contributing/create#待办)：

- 模板仓库地址确定后，填进 `src/source.ts` 的 `DEFAULT_SOURCE`，同步更新 `--help` 和文档里「暂无，必填」的说明
- `@ruleo/*` 发布后，删掉 [创建项目](/guide/create/#before-publish) 里「发布之前怎么试用」一节

### 模板预置 TanStack Pacer {#pacer}

[TanStack Pacer](https://tanstack.com/pacer/latest/docs/overview) 管函数什么时候执行，覆盖防抖、节流、限流、队列、批处理五种模式。每种都有同步和异步版本，状态可以订阅（`isPending`、`executionCount` 等），还提供 React / Vue 等框架的 hooks。它和模板里的 TanStack Query 是同一个生态：Query 负责取数据，Pacer 负责什么时候触发，比如防抖后的搜索词再放进 `queryKey`。

**打算：模板预置 Pacer，项目里的防抖、节流统一用它。等 1.0 再做。** 统一的好处是同一个项目里不会同时出现手写 `setTimeout`、lodash、VueUse 等多种写法，卸载清理、类型和 `isPending` 状态都由库处理，以后的上传队列、批量上报也用同一套 API。

为什么等（2026-11 的情况）：

- 还是 beta，官方说 API 还会变。React 适配器半年内从 0.21 升到 0.24，0.x 的 minor 也可能不兼容；生成的项目各自锁版本，[`upgrade-template`](/guide/create/#upgrade) 只合并模板的改动，项目自己写的用法每次升级都要逐个迁移
- agent 不熟：Pacer 很新，0.x 期间 API 还改过名字，agent 容易写出不存在的 hook。到 1.0 时 API 稳定，模型也更熟
- Vue 适配器 `@tanstack/vue-pacer` 的 composable 已经和 React 版对齐（`useDebouncedValue`、`useThrottler` 等），但 2026-10 才首次发布，还没经过实际使用（README 里的 "needs a contributor" 是旧的）
- 官方 devtools（`@tanstack/pacer-devtools`）只是状态检查器，能看实例列表、当前 State / Options，也能手动 Flush / Cancel；没有调用、执行、拒绝的时间轴，要看时序得自己在回调里记

1.0 后落地时要配齐三件事，缺一件都只是多了一个依赖：

- **模板仓库**：依赖锁精确版本；`AGENTS.md` 写一段速查（防抖、节流用哪几个 hook / composable，附正确示例，不要手写、不要引 lodash）
- **eslint-config**：用 `no-restricted-imports` 拦下 lodash 的 `debounce` / `throttle`、`throttle-debounce`、VueUse 的 `useDebounceFn` 等，报错写明改用哪个 hook（思路同 depcruise 的「请求库只在 api 层」）；放默认配置还是做成开关，届时再定。手写 `setTimeout` 防抖拦不住，只能靠 `AGENTS.md`
- **范围写准**：规则是「需要防抖、节流时用 Pacer」，不是到处加；React 里渲染慢优先 `useDeferredValue`，请求去重、重试交给 TanStack Query
