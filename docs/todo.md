---
outline: [2, 3]
---

# TODO

仓库接下来要做、待评估的事，都放在这一页。做完的从这里删掉，实现时按需要写架构决策（[设计](/design/)）。

```pele
kanban
  todo[TODO]
    ci[远端 CI]
    e2e[E2E 与视觉回归]
    templatevite[模板同步 testing 选项]
    generators[模板仓库加生成器]
  agent[待评估：agent 协作]
    split[CLAUDE.md 按包拆分]
    skills[落地 cli-skills 决策]
    mwg[模板预置 modern-web-guidance]
    hook[编辑后即时 lint]
    evals[agent 指令回归测试]
    routing[路由约定抽成团队技能]
  infra[待评估：工程成熟度]
    contract[API 契约层]
    release[发版流程收进 CLI]
    upgrade[模板升级]
    budget[体积与性能预算]
    mutation[变异测试]
    tokens[设计 token]
    reacta11y[React 无障碍规则]
  blocked[等外部条件]
    source[填模板仓库地址]
    publish[删除发布前试用说明]
```

## TODO {#marked}

### 远端 CI {#ci}

本地 hooks 只检查增量，完整检查（`pnpm verify`）目前只能手动跑，还没有远端兜底。CI 里只调用 `pnpm verify`，逻辑不写进 CI 配置，以后从 GitHub 迁到 GitLab 时只换外壳。

### E2E 与视觉回归 {#e2e}

静态检查证明不了页面能用。用 Playwright 写可以反复运行的用例，顺带用 axe 检查无障碍；agent 能驱动浏览器自己验证，但验证结果要沉淀成用例。

### 模板同步 testing 选项 {#template-testing}

`@ruleo/vite-config` 去掉了 `@ruleo/vite-config/vitest` 入口，`testing()` 并进了 `conventions()`（默认开启）。模板仓库（不在本仓库）要跟着改：`vite.config.ts` 删掉 `testing()` 和它的 import，第一行加 `/// <reference types="vitest/config" />`；`AGENTS.md` 里提到 `testing()` 的地方改成 `conventions()` 的 `testing` 选项，并说明测试配置写在 `vite.config.ts` 的 `test` 字段、不要另建 `vitest.config.ts`。改完后对照 [认识生成的项目](/guide/project#vite) 里展示的 `vite.config.ts`。

### 模板仓库加生成器 {#generators}

`ruleo generate` 已经能用，但模板仓库（不在本仓库）里还没有生成器。要在它的根目录加 [`generators.json`](/reference/ruleo#generators-json) 和 Vue 的 `page`、`component`、`composable`、`store`、`api` 几个生成器；CI 里把每个生成器在模板项目里实际生成一遍再跑 `pnpm verify`；模板的 `ruleo.config.ts` 写上 `generate`，`AGENTS.md` 写明新建页面、组件时先用 `pnpm ruleo generate list --json` 查有哪些生成器。

## 待评估：agent 协作 {#agent}

### CLAUDE.md 按包拆分 {#split-claude-md}

根目录的 `CLAUDE.md` 每次对话都整份加载，已经两百多行。各包的内容挪到 `packages/*/CLAUDE.md`，agent 读到那个目录时才加载，根目录只留全局约定和索引。

### 落地 cli-skills 决策 {#cli-skills}

[检查脚本收进 CLI，用法由 skill 沉淀给 agent](/design/decisions/cli-skills) 目前还是「提议中」，它解决的是 agent 不知道有哪些工具、什么时候该用。CLI 的形态和插件机制见 [ruleo CLI](/design/decisions/ruleo-cli)（试验中，命令是 `pnpm ruleo`），按 [ruleo CLI 实施方案](/contributing/ruleo-cli) 分阶段实现：`check` 和 `turbo-discover` 已经收进去了，另外加了给人用的 `run`，`explain`、`info`、`sync` 和 skill 还没做。

### 模板预置 modern-web-guidance {#modern-web-guidance}

[modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) 是浏览器厂商和 MDN 维护的 skill，agent 写 HTML / CSS / 前端 JS 之前先取回现代写法的 guide。打算在模板的 `.claude/settings.json` 里以项目级插件的方式启用，并在模板的 `AGENTS.md` 里写明浏览器支持策略（按 [浏览器档位](/design/decisions/browser-tiers)）。落地前要确认国内网络下能不能用。详见 [cli-skills 决策](/design/decisions/cli-skills) 末尾的待办。

### 编辑后即时 lint {#edit-hook}

在 `.claude/settings.json` 里加 PostToolUse hook，agent 每改一个文件就跑一次 oxlint 和这个文件的 ESLint，几百毫秒内拿到结果，不用等到提交。这份配置可以随模板一起发出去。

### agent 指令回归测试 {#agent-evals}

准备几个标准任务（比如「加一个带请求的列表页」），用 headless 的 Claude Code 去跑，检查 `pnpm verify` 能否通过、分层有没有被破坏。这样改了 `CLAUDE.md`、skill 之后，能知道 agent 的表现是变好还是变差。

### 路由约定抽成团队技能 {#routing-skill}

模板改用 vue-router 5 的约定式路由后，agent 要知道的路由约定暂时写在模板的 `AGENTS.md` 里：页面私有的逻辑放哪、路由 meta 用 `definePage()`、路由名是大驼峰（`users/index.vue` 是 `Users`，2026-12-10 从文件路径名 `'/users/'` 改过来，模板的 `AGENTS.md` 要跟着改）、shell 里 `[id]`、`(admin)` 这类路径要加引号。能检查的已经写成了规则（`views-only-in-router`、`ruleo/router-view-in-parent-route`）。

问题是 `AGENTS.md` 在创建项目时复制一份，之后和共享包脱节：规则升级了，老项目的说明不会跟着变。打算把这些说明抽成团队开发的 skill，跟着共享包或团队插件统一更新。

还没定的是说明怎么进项目：项目的 `CLAUDE.md` 用 `@node_modules/...` 直接引用（只有 Claude Code 认），还是 `pnpm ruleo sync`（见 [ruleo CLI](/design/decisions/ruleo-cli)）把各包的说明同步进 `AGENTS.md` 里一段有标记的区域，再由 `pnpm verify` 检查是否过期（所有 agent 都能读到）。和 [cli-skills 决策](/design/decisions/cli-skills) 一起考虑。

## 待评估：工程成熟度 {#infra}

### API 契约层 {#api-contract}

模板已经固定用 MSW 写接口 mock（见 [模板的数据请求和工具库](/design/decisions/data-libraries)），但 DTO 类型和 mock 数据都是手写的。有 OpenAPI 文档的项目可以由它生成 DTO 类型和 MSW 的 handlers，`api/` 层的边界再用 zod 做运行时校验，agent 就不会编造字段。依赖后端有没有 OpenAPI，属于业务选择，适合做成模板的可选层。

### 发版流程收进 CLI {#release}

`@ruleo/*` 以 npm 包发布，目前没有版本号和 changelog 的流程，使用方升级时不知道改了什么。

使用者这一侧已经做好：ruleo 会提示新版本，更新后显示更新日志（[修订](/design/decisions/ruleo-cli#revision-update)），现在靠假的 registry 和日志验证。定发版流程时要给它两样东西：

- `@ruleo/cli` 的包里带上 `CHANGELOG.md`：写进 `package.json` 的 `files`，`pnpm pack` 不会自动带上它
- 每个版本一个一级或二级标题，以版本号开头（`## 1.3.0`，带链接和日期也行）。生成工具的格式不一样时改 `packages/cli/src/core/updates/changelog.ts`

打算做成 [ruleo CLI](/design/decisions/ruleo-cli) 的一个内置插件（`pnpm ruleo release`），流程（记录变更 → 算版本号 → 生成 changelog → `pnpm publish`）由命令固定下来，用法再用 skill 交给 agent。底层用不用 Changesets，做的时候再定。发布必须用 `pnpm publish`（npm 不认 `publishConfig.exports`），这一点也由命令保证。

### 模板升级 {#template-upgrade}

已经生成的项目怎么跟上新的约定，比如 `create-ruleo upgrade` 或 codemod。生成的项目多了以后一定会遇到。

### 体积与性能预算 {#budget}

用 size-limit、Lighthouse CI 给产物体积和性能设上限，agent 引入大依赖时能被拦下。

### 变异测试 {#mutation}

故意往源码里改出 bug（`>=` 改成 `>`、返回值改成常量），看测试能不能发现。agent 写的测试常常只是在重复实现，覆盖率高却没测到东西，变异测试能把这类测试找出来。

**结论：不急，排在远端 CI 和发版命令之后。** 常规业务项目很少用它（慢、门槛高），所以模板不默认带；本仓库的包是给别人装的基础设施，测试又多由 agent 写，值得做，但只用轻量的做法：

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
