# 在仓库里开发

这一分类写给要修改 ruleo 仓库本身的人：改某个共享包、新增一个包、写文档。只是在业务项目里使用这些包的话，读 [指南](/guide/) 就够了。

## 仓库结构 {#structure}

ruleo 是一个 pnpm workspace + Turborepo 的 monorepo（选型原因见 [架构决策：Monorepo](/design/decisions/monorepo)）：

| 目录                           | 内容                                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `playground/react/`            | 试用 React 侧共享包的应用（React + Vite），目前只是一个 Hello World，用来调试模板                                |
| `playground/vue/`              | 试用 Vue 侧共享包的应用（Vue + Tailwind v4）                                                                     |
| `configs/ts-config/`           | 共享 tsconfig：base / node / react-app / react-library / vue-app / vue-library                                   |
| `configs/eslint-config/`       | 共享 lint 规则（ESLint 配置 + 随包发布的 oxlint 配置）                                                           |
| `configs/stylelint-config/`    | 共享样式检查规则                                                                                                 |
| `configs/depcruise-config/`    | 共享依赖检查规则：分层方向、循环依赖、依赖卫生，按框架提供预设                                                   |
| `configs/vite-config/`         | 共享 Vite 约定：插件 `conventions()`                                                                             |
| `configs/lefthook-config/`     | 共享 Git hooks 配置                                                                                              |
| `packages/templates/`          | 模板仓库的读取和组合：拉取、按层组合出新项目，`ruleo create` 和 `ruleo generate` 共用                            |
| `packages/create/`             | `create-ruleo`（`pnpm create @ruleo`）：只把参数转给 `ruleo create`                                              |
| `packages/cli/`                | `ruleo`：检查、说明、创建项目、生成代码收进一个命令，内置功能都是插件；怎么改它见 [开发 ruleo](/cli/development) |
| `packages/frame/`              | 逐帧执行的调度器（运行时包）                                                                                     |
| `packages/tailwind-utilities/` | Tailwind CSS v4 工具类（纯 CSS）                                                                                 |
| `docs/`                        | 本文档站（VitePress）                                                                                            |

`playground/` 里的应用只用来试用和验证共享包、模板，不是要交付的产品，按框架分 `vue/`、`react/`。`configs/` 只放配置预设：使用方在 `eslint.config.ts`、`tsconfig.json` 这类配置文件里引用它们。命令行工具和进产物的运行时包放在 `packages/`。

仓库里的应用和文档站都像使用方一样引用这些共享包，区别只是包来自 workspace 链接而不是 npm。所以改了一个包，仓库里引用它的地方下一次运行检查就会用上，相当于自己先当一回使用方。

## 环境准备 {#setup}

和使用方一样：Node 24 + Corepack，装法和支持的版本见 [快速开始：准备](/guide/getting-started#requirements)。仓库根目录有 `.nvmrc`，fnm 开了 `--use-on-cd` 时进目录自动切换；`pnpm-workspace.yaml` 开了 `engineStrict`，Node 版本不对时 `pnpm install` 直接失败。

`engines.node` 照抄依赖要求的交集，现在是 `^22.22.2 || ^24.15.0 || >=26`，由 stylelint、jsdom 等决定。升级依赖后如果 `pnpm install` 报某个依赖的 `ERR_PNPM_UNSUPPORTED_ENGINE`，说明这个范围变了：根目录和每个共享包（`frame`、`tailwind-utilities` 不在 Node 里运行，没写）的 `engines.node` 要一起改，再同步模板仓库 base 层的 `package.json` 和文档里写的版本（[快速开始](/guide/getting-started#requirements)、本页、[新增一个共享包](./new-package#package-json)）。

各包之间有没有写成一样的，由 `packages/cli/test/repository.test.ts` 检查：`engines.node`、`typescript` 的版本、有 tsconfig 的包都有 `typecheck` 脚本、`@ruleo/ts-config` 各预设的 `tsBuildInfoFile` 不重名、要发布的包写全了发布信息，以及上面三页文档里的 Node 范围。模板仓库不在本仓库，它那一份只能手动同步。

## 常用命令 {#commands}

都在仓库根目录执行：

```sh
pnpm verify                            # 改完代码必须跑：typecheck + lint + depcheck + knip + test + turbo:check
pnpm lint:fix                          # 自动修复 import 排序等大部分 lint 问题，先跑它再手动改
pnpm ruleo turbo-discover               # 新增或改了 package.json 脚本后跑，报告哪些脚本该进 turbo
pnpm ruleo check --changed              # 只查这次改动影响到的包（和 verify 查的是同一批）
pnpm docs:dev                          # 启动文档站开发服务器
pnpm docs:build                        # 构建文档站
pnpm --filter @ruleo/eslint-config test # 只跑一个包的某个脚本
```

`pnpm verify` 并行执行所有任务，某个任务失败也会跑完其余的，只输出错误。它只检查、不改文件，修复用 `lint:fix`。

提交时的 Git hooks 只查这次提交的增量，完整的检查只有这条命令，改完代码要自己跑；远端 CI（`.github/workflows/verify.yml`）跑的也是它，在 `engines` 支持的 Node 22、24、26 上各跑一遍，另外构建一次文档站；只准备环境，检查逻辑不写进去。

## 共享包的共性约束 {#constraints}

### 在仓库里不构建 {#no-build}

`eslint-config`、`stylelint-config`、`depcruise-config` 等共享包在仓库里**不构建**，由 Node 原生的类型擦除直接运行 `src/` 下的 `.ts` 文件。所以：

- 相对导入必须带 `.ts` 后缀
- 只能用可擦除的语法：不能用 `enum`、`namespace`、构造函数的参数属性

这两条都有检查：后缀由 ESLint 的 `import/extensions` 查（各包的 `eslint.config.ts` 用 `requireImportExtensions: ['src/**']` 打开），语法由 `@ruleo/ts-config/node.json` 的 `erasableSyntaxOnly` 在类型检查时查。`frame` 由使用方打包、不由 Node 直接运行，不开，相对导入也不带后缀（见 [维护 @ruleo/frame](./frame)）。

只有发布时才用 tsdown 构建到 `dist/`，见下一节。

### tsconfig 的个数 {#tsconfigs}

在 Node 上运行的包（配置预设、CLI、库）只有一个 `tsconfig.json`，继承 `@ruleo/ts-config/node.json`，源码、测试和配置文件都在里面。有浏览器代码的（`packages/frame`、`playground/*`、`docs`）才分成两个：`tsconfig.json` 管 `src/`（没有 Node 类型，误用 `process`、`fs` 会报错），`tsconfig.node.json` 管配置文件。写法见 [新增一个共享包](./new-package#tool-configs)。

tsconfig 里不要写 `baseUrl`：TypeScript 6 会报 `TS5101`，报错建议的是加 `ignoreDeprecations` 压掉它，不要照做，去掉 `baseUrl`、`paths` 写成相对路径 `./src/*`。

### 发布 {#publish}

由 CI 发布，不在本机发：改动时写一份变更说明，合并「发布」PR 后自动发到 npm，步骤见 [发版](./release)。打包时要满足这几条：

- 仓库内 `package.json` 的 `exports` 指向 `src/` 下的源码；`prepack` 会自动用 tsdown 构建 `dist/`，`publishConfig.exports` 把入口换成构建产物
- **必须用 `pnpm publish`**：npm 不认 `publishConfig.exports`，发布出去的包会指向源码里的 `.ts` 文件，而 Node 不对 `node_modules` 里的 `.ts` 文件做类型擦除
- 运行时要用的包放 `dependencies`，被检查的工具本身（`eslint`、`stylelint` 等）是 peer
- 包里的文件路径一律相对包自身定位，不要写死使用方的路径
- 各包的 `test/package.test.ts` 会实际打包一次，确认发布出去的产物和源码行为一致；有的包还会装进临时项目真实运行，这时需要联网拿依赖元数据

## 测试的写法 {#testing}

- **真实运行工具**：测试在临时目录里建小项目，真实运行 oxlint、ESLint、stylelint、dependency-cruiser、Vite、lefthook 等，断言实际的输出。很多问题出在拼接处，只有真实运行才看得到
- **快照先看 diff 再更新**：改了规则或升级插件后，快照测试会失败并显示 diff。确认变化是你想要的，再用 `test -u` 更新
- **独立手写的期望值**：分层的期望依赖表、规则名清单这类期望值不从源码推导，否则规则写错了测试也发现不了
- **每个例外都有用例**：新规则至少一个「拦下」和一个「放行」的用例，规则里的每个例外都要有用例覆盖，去掉例外时测试应当失败

测试文件放哪：`configs/*`、`packages/*` 的测试都在各包的 `test/` 目录下；`playground/` 里的应用按模板的约定，测试和源文件放在一起（`Xxx.tsx` 旁边放 `Xxx.test.tsx`，`@ruleo/vite-config` 默认只收 `src/**/*.test.{ts,tsx}`）。

各包的测试细节见各自的维护页面：[ESLint](./eslint)、[Stylelint](./stylelint)、[依赖检查](./depcheck)、[Vite](./vite)、[Git hooks](./git-hooks)。

## 改了共享包，仓库外面和文档里要跟着改的 {#sync}

这几处没有检查能发现，改的时候自己记着：

- **模板的 `AGENTS.md` 和 `docs/`**：给 agent 的说明，创建项目时复制进去。`AGENTS.md` 只有命令、必须遵守的规则和索引，具体写法按主题放在 `docs/`。共享包改了分层、报错的处理方式、Git hooks 的行为时，同步改它
- **原样展示模板配置的页面**：[认识生成的项目](/guide/project) 和各工具的概览页贴的是模板仓库里的 `tsconfig.json`、`eslint.config.ts` 等文件。模板改了这些文件，或者共享包改了入口的写法（选项名、导入路径），这些页面要一起更新
- **模板仓库 base 层的 `package.json`**：Node 范围变了要同步，见 [环境准备](#setup)

## 接着读 {#next}

- 新增一个共享包：[新增一个共享包](./new-package)
- 写变更说明、发一个版本：[发版](./release)
- 写文档或架构决策：[写文档与架构决策](./docs)
