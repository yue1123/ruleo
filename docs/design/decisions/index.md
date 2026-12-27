# 架构决策总览

这里记录项目里每个关键选型**为什么这么选**。代码能告诉你"是什么"，这里补上"为什么"和"代价是什么"。

| 主题                                    | 结论                                                                                                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Monorepo](./monorepo)                  | pnpm workspace + Turborepo；验证用的应用放 `playground/`，配置预设放 `configs/`，命令行工具和运行时包放 `packages/`                                                                            |
| [供应链防护](./supply-chain)            | pnpm 自带的 `minimumReleaseAge`（只装发布满 1 天的版本）+ `strictDepBuilds`（安装脚本要明确允许或忽略），配置文件纳入 `risky-paths`                                                            |
| [发版](./release)                       | （试验中）Changesets 管版本和更新日志，所有包共用一个版本号；合并「发布」PR 后由 CI 用 npm 可信发布发出，不存 token                                                                            |
| [CLI 与 skill](./cli-skills)            | （提议中）检查脚本收进一个 CLI，`--help` 是用法的唯一来源；skill 只沉淀何时用、按什么流程用                                                                                                    |
| [ruleo CLI](./ruleo-cli)                | （试验中）常用功能收进 `@ruleo/cli`（`pnpm ruleo <命令>`），输出以 agent 为先；团队在 `ruleo.config.ts` 里注册插件，可以加命令、往内置命令里加子命令，但不能改动内置功能；内置功能也用插件实现 |
| [turbo 配置](./turbo-discover)          | `turbo-discover` 按脚本实际做的事给建议、检查配错，不生成 turbo.json，是 `@ruleo/cli` 的内置插件                                                                                               |
| [创建项目](./create)                    | `create-ruleo` 从独立的模板仓库拉取模板，按层组合；质量工具按模板固定，不给开关；TS 必选                                                                                                       |
| [TypeScript 配置](./typescript)         | 固定 TS `~6.0`，strict + `noUncheckedIndexedAccess`，配置也用 TS，开启 `incremental`；`@ruleo/ts-config` 提供 React / Vue 预设                                                                 |
| [Lint](./lint)                          | 规则在 `@ruleo/eslint-config` 定义，ESLint 为主；oxlint 按手写的配置先跑一批规则                                                                                                               |
| [样式检查](./stylelint)                 | stylelint 继承官方 recommended，规则在 `@ruleo/stylelint-config`；内置放行 Tailwind                                                                                                            |
| [应用分层](./layering)                  | 传统分层 + dependency-cruiser 强制依赖方向，按框架区分 React / Vue                                                                                                                             |
| [依赖检查](./depcheck)                  | 用 dependency-cruiser 而不是 ESLint 规则，规则在 `@ruleo/depcruise-config`                                                                                                                     |
| [未使用代码](./knip)                    | Knip 查没人用的文件、导出和依赖；本仓库在根目录跑一次，接进 `pnpm verify`，不进 pre-commit；模板用 `knip` 层，暂不做共享配置包                                                                 |
| [真实浏览器冒烟测试](./e2e)             | 模板用 `e2e` 层：Playwright 打开构建出来的每个页面，确认不是白屏，接进 `pnpm verify`；用系统里的 Chrome，不另外下载                                                                            |
| [改动过的测试重复跑](./repeat-tests)    | 模板的 `pnpm test:repeat` 用 Vitest 自带的 `--changed` 和 `--repeats` 把改动影响到的测试跑 10 遍，放在 CI，不进 `pnpm verify`                                                                  |
| [Vite 共享配置](./vite-config)          | 做成插件 `conventions()`（测试默认值也是它的选项），只补缺省值、违反约定直接报错，规则在 `@ruleo/vite-config`                                                                                  |
| [Tailwind 工具类](./tailwind-utilities) | （试验中）一份 CSS，用 v4 的 `@utility` 定义，命名跟着 Tailwind 原生走；前提由工具类用 `:where()` 自己补上，规则在 `@ruleo/tailwind-utilities`                                                 |
| [浏览器兼容](./browser-tiers)           | （提议中）创建项目时选现代档（Tailwind v4）或兼容档（Chrome 69+，Tailwind v3），目标浏览器写进 browserslist，两档写法相同                                                                      |
| [多语言图片](./i18n-images)             | （试验中）`conventions({ i18nImages })` 扫描 `src/assets/i18n/<语言>/`，生成 `:lang()` 切换的 CSS 变量和 `bg-i18n-*`、类型化的 `i18nImage()`；名字写错由 lint 和类型检查报出                   |
| [状态管理](./state)                     | 服务端数据用 TanStack Query，客户端 UI 状态用 zustand                                                                                                                                          |
| [逐帧执行](./frame)                     | 自己实现 `@ruleo/frame`：所有组件共用一个循环、先读后写，接口和 Motion 的 frame 一致；一个回调抛错不影响其他回调，测试里假计时器能控制；lint 禁止直接调 rAF                                    |
| [数据请求和工具库](./data-libraries)    | 模板固定用 TanStack Query、MSW（`src/mocks/`，开发和测试共用）、es-toolkit；用法由 lint 和依赖检查固定                                                                                         |
| [请求层](./http-layer)                  | 生成的项目里请求层是本地 workspace 包 `packages/http`（`@local/http`，基于 ky），只放机制，项目相关的配置由应用注入；重试只在 TanStack Query；依赖检查的 `httpPackage` 固定边界                |
| [文档站](./docs-site)                   | VitePress                                                                                                                                                                                      |
| [包列表](./packages-page)               | 构建时从 npm 拉取，描述和 README 读自 tarball，浏览器不请求 npm                                                                                                                                |
| [Git hooks](./git-hooks)                | lefthook，规则在 `@ruleo/lefthook-config`；pre-commit 检查暂存文件和受影响包的类型，`pnpm install` 后经 `prepare` 自动安装                                                                     |

## 新增一篇决策 {#write}

格式、放在哪、怎么加到侧边栏、决策被推翻时怎么处理，见 [写文档与架构决策](/contributing/docs#decisions)。
