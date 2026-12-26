# ruleo CLI 实施方案

本页把 [ruleo CLI 的架构决策](/design/decisions/ruleo-cli) 拆成可以一步步落地的任务：做什么、按什么顺序、做到什么程度算完成。为什么这样设计看决策，这里不重复。

已经做好的部分怎么维护不在这里：目录结构、依赖方向和测试的写法在 [开发 ruleo](./development)，插件能用的接口在 [插件 API](./plugin-api)。本页只留阶段、约束和还没定的事，全部实现以后删掉。

## 总览 {#overview}

`packages/cli`（包名 `@ruleo/cli`，命令 `ruleo`），分六个阶段实现：

```mermaid
flowchart LR
  p0[阶段 0<br/>准备] --> p1[阶段 1<br/>内核 + 迁入 turbo-discover]
  p1 --> p2[阶段 2<br/>check]
  p1 --> p3[阶段 3<br/>explain + info]
  p2 --> p4[阶段 4<br/>ai + skill]
  p3 --> p4
  p4 --> p5[阶段 5<br/>插件 API 对外]
  class p1 ghHit
```

阶段 1 最关键：内核和插件 API 在这一步成形，后面的命令都是往里加插件。阶段 2、3 互不依赖，可以同时做。

| 阶段 | 内容                       | 状态                                  |
| ---- | -------------------------- | ------------------------------------- |
| 0    | 准备                       | 已完成                                |
| 1    | 内核 + 迁入 turbo-discover | 已完成                                |
| 2    | check                      | 已完成（输出只做了第一步）            |
| 3    | explain + info             | info 已完成，explain 未开始           |
| 4    | ai（原 sync）+ skill       | ai 已完成；skill 写好了，还没随包发布 |
| 5    | 插件 API 对外              | 未开始                                |

::: warning 命令叫 ruleo，不叫 repo
原来定的命令名是 `repo`，写成 `pnpm repo <命令>`。实测跑不到我们的 CLI：pnpm 把 `repo` 当成自己的命令转给 `npm repo`（打开某个 npm 包的仓库主页），`package.json` 里写同名脚本也盖不掉。所以 bin 改成了 `ruleo`；包名 `@ruleo/cli`、配置文件 `ruleo.config.ts`、环境变量 `RULEO_DEBUG` 没有跟着改。见决策的 [修订](/design/decisions/ruleo-cli#revision-ruleo)。
:::

**这次做的**：内核、插件机制、`check`、`explain`、`info`、`ai`（取代原计划的 `sync`）、`turbo-discover`，以及给 agent 的 skill。不在阶段里、另外加了的：`run`（搜索、运行各包的脚本）、`generate`（按模板仓库里的生成器新建代码）、`completion`（shell 补全），见 [之后的命令](#later)。

**这次不做的**：

| 不做                                                 | 原因或去向                                  |
| ---------------------------------------------------- | ------------------------------------------- |
| TUI                                                  | 决策里定了暂不做                            |
| 插件改写内置功能                                     | 决策里定了不允许                            |
| `doctor`、`add`、`gen api`、`upgrade`、`release`     | 第一版之后按需要加，见 [之后的命令](#later) |
| 声明式命令（在 `ruleo.config.ts` 里写命令名 → 脚本） | 还没定，见 [待定事项](#open)                |

## 实现时要对照的约束 {#constraints}

从决策里摘出来的硬约束，每个阶段的代码评审都按这张表过一遍：

| 方面         | 约束                                                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 调用         | 装成 devDependency，一律写 `pnpm ruleo <命令>`（文档、skill、`AGENTS.md`、报错提示里都是）；`package.json` 的脚本里直接写 `ruleo <命令>`                                                                          |
| 交互         | 没有 TTY 时不提问，缺参数直接报错                                                                                                                                                                                 |
| 输出         | 每个命令都有 `--json`；退出码 `0` 通过、`1` 发现问题、`2` 命令本身出错；报错第一行是一句完整的改法                                                                                                                |
| 改文件       | 只给建议不直接改，能确定的改法用 `--patch` 输出 git diff；例外是 `generate`，它只新建文件、从不改已有的；`completion` 往家目录的启动文件末尾加一行引用补全脚本                                                    |
| 插件能做的   | 新增命令；往声明了 `multiple: true` 的命令里加子命令。任何重名都报错                                                                                                                                              |
| 插件不能做的 | 替换、删除、关闭内置命令和子命令；拿到内置检查的结果去改；碰内核（输出、参数解析、加载）                                                                                                                          |
| 内置插件     | 放在 `src/plugins/<名字>/`，只能引用插件 API 的公开入口，彼此不互相 import；要用另一个插件的功能时，由那个插件往命令里加子命令（`check turbo`）                                                                   |
| 插件入口     | 只放声明，重的依赖在 `run` 里动态 import                                                                                                                                                                          |
| 依赖         | 不把 ESLint、dependency-cruiser、turbo 这些要调用的工具放进 `dependencies`，用项目里装的（turbo 是可选的 peer）；运行时要用的库放 `dependencies`，只在用到的 `run` 里动态 import                                  |
| 报错         | 内核用 `CliError`（照 `CreateError`（现在的 `TemplateError`）、`ConventionsError` 的写法；`RepoError` 过不了 unicorn 的缩写检查），第一行是改法，每种报错有稳定的 `code`；插件要告诉使用者怎么改时抛 `UsageError` |

## 阶段 0：准备 {#phase-0}

**已完成。** 参数解析和配置加载的结论在 [待定事项](#open)。

| 任务                                                                                                                 | 完成标准                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `turbo-discover` 的人工判断支持写原因（`{ "category": "side-effect", "reason": "…" }`）                              | 有用例，旧写法照样能用                                                        |
| 修正 `turbo-discover` 输出的两处措辞：有建议时第一行仍写「没有发现问题」；写了 `--outDir` 时依据仍写「按默认值推断」 | 有用例                                                                        |
| 选参数解析方式：`node:util` 的 `parseArgs`（`turbo-discover`、`create` 在用）还是引入库                              | 要能按命令的 `args` 声明生成 `--help`、支持子命令；结论写进 [待定事项](#open) |
| 选配置加载方式：Node 原生类型擦除还是 jiti                                                                           | 两者耗时差不多（见决策的「启动开销」），按兼容性和报错信息选                  |
| `risky-paths` 加上 `**/ruleo.config.*`                                                                               | `configs/lefthook-config` 里有「拦下」和「放行」的端到端用例                  |

前两项是 [CLI 与 skill](/design/decisions/cli-skills#开工前要先做的事) 里列的，agent 会直接读这些输出，迁入之前先改好。

## 阶段 1：内核 + 迁入 turbo-discover {#phase-1}

**已完成。** 和下面的计划不一样的地方：

- 命令是 `pnpm ruleo turbo-discover`；根目录保留了 `turbo:check`、`turbo:discover` 两个脚本作别名（`verify` 的任务列表里用的是 `turbo:check`）
- `--json` 的输出换成了内核统一的形状：原来整份是发现结果，现在发现结果在 `items[0].data` 里
- 原来对外导出的 `discover`、`formatReport` 不再是公开 API：`@ruleo/cli` 只导出插件 API
- 测试没有放进 `src/plugins/turbo-discover/`，在 `test/turbo-discover/`
- `--patch` 没有用 jsonc-parser 的 `modify`：它自带的格式化会把改动处前后的行一起重排（写在一行里的数组被展开）。现在只用它找位置，文字自己拼

**做什么**：

1. 按 [新增一个共享包](/contributing/new-package) 建 `packages/cli`：`bin` 是 `ruleo`，`exports` 指向 `src/index.ts`，`publishConfig` 指向 `dist/`
2. 实现 `core/`：读配置、注册表、参数解析和 `--help`、输出、`CliError`、API 版本检查；内核服务先只做 `workspace`
3. 把 `packages/turbo-discover` 的源码和测试搬进 `src/plugins/turbo-discover/`，命令变成 `pnpm ruleo turbo-discover`，参数不变（`--check`、`--json`、`--verbose`）
4. 根目录的 `turbo:check`、`turbo:discover` 改成调用 `ruleo`，删除 `packages/turbo-discover`
5. 顺带实现决策里提议的 `--patch`（见 [CLI 与 skill](/design/decisions/cli-skills#提议-建议和改法用-git-diff-格式输出)），这是第一个用到 `Result.patch` 的地方

**完成标准**：

- `pnpm verify` 通过，`//#turbo:check` 调用的是 `ruleo`
- `pnpm ruleo --help` 列出命令和来源；`pnpm ruleo --help --json` 输出结构化的命令列表
- 内核的用例：命令重名、子命令重名、插件 API 版本不兼容、配置文件写错时，都报 `CliError`，退出码 `2`，第一行是改法
- 一个写在临时项目里的 `.ts` 插件能注册命令并真实运行（端到端）
- `plugins/` 只引用公开入口的规则生效：故意引用 `core/` 时检查失败

**迁移要改的地方**（仓库里引用 `turbo-discover` 的文件）：

- 根目录 `package.json`、`knip.config.ts`、`CLAUDE.md`
- `docs/guide/turbo.md`、`docs/guide/workflow.md`、`docs/guide/index.md`
- `docs/reference/index.md`、`docs/contributing/index.md`、`docs/contributing/new-package.md`
- `docs/design/decisions/turbo-discover.md`、`monorepo.md`、`index.md`、`cli-skills.md`
- `docs/.vitepress/config.ts`
- 各包 `package.json` 里的 `turboDiscover` 字段名保持不变，不用改

## 阶段 2：check {#phase-2}

**已完成**，输出只做了下表的「先」这一步。和下面的计划不一样的地方：

- `check turbo` 不在内置插件 `check` 里，由 turbo-discover 插件加进来：内置插件之间不互相引用，`check` 调不到发现程序
- 子命令怎么运行脚本（`src/plugins/check/script.ts`）：有 turbo.json 时先用 `--dry=json` 问 turbo 会安排哪些包，再对它们 `turbo run <脚本>`，按输出里 `包名:脚本: ` 的前缀认出失败的包；没有 turbo、或 turbo 没有安排某个包的这个任务时，在那些包里 `pnpm run <脚本>`，不能确认跑过的包不算通过。monorepo 的根目录不算一个包，除非它是应用（没有 turbo、`dependencies` 用 `workspace:` 依赖了子包，和 lefthook 的 typecheck 同一条规则），或 `turbo.json` 里声明了 `//#脚本名`
- 内置的子命令一个一个跑，不同时起，所以排在后面的，`durationMs` 里包含等前面的时间。同时起省不了多少，还会抬高负载：2026-12-27 在 12 核机器上跳过缓存各测两轮，排队 130、116 秒，同时起 110、102 秒，大半花在 `test` 上。这时 turbo 的并发数是本仓库设的 3，两种都没有超时；一次 `turbo run` 跑全部任务、并发数用默认的 10 时，有 2 个测试超时。没有调低并发数的项目更容易超时，所以保留排队（几项同时起、并发数又是 10 的情况没有测）
- `--changed` 的规则见 [插件 API](./plugin-api#affected) 里的 `workspace.affected()`。Knip 看的是整个仓库，只要有包受影响就整个跑；`check turbo` 只在改动碰了 JSON 文件时才跑（tsconfig 的 `extends` 能指向任何名字的 JSON）

**做什么**：

1. 把 verify 的各项拆成子命令，由内置插件 `check` 声明：`check typecheck`、`check lint`、`check depcheck`、`check knip`、`check test`、`check turbo`
2. 子命令自己调用项目里的脚本和工具（上下文里没有运行工具的服务，见 [插件 API](./plugin-api#context)）；几条子命令都要用的调用方式写成 `src/plugins/check/` 里的工具函数
3. `--changed` 只查这次改动影响到的包：做法参考 `configs/lefthook-config/src/scripts/typecheck.sh` 的 `--filter=...{./目录}`。相对什么算改动、根目录的文件改了算不算全部受影响，在这一步定；算出来的结果几条子命令共用，放进 `workspace`（如 `affected()`）
4. 外部插件已经可以往 `check` 里加子命令（内核骨架里实现了）

**输出的结构化程度分两步**：

| 步骤 | 每条子命令给出什么                                                                              |
| ---- | ----------------------------------------------------------------------------------------------- |
| 先   | 通过 / 失败、出错的包、工具的原始输出（和 `pnpm verify` 的信息量一样，但格式统一、能 `--json`） |
| 后   | 解析成 `Issue`（文件、行号、规则名、改法），工具有 JSON 输出的先做（ESLint、oxlint、depcruise） |

**完成标准**：

- `pnpm ruleo check` 的结果和 `pnpm verify` 一致：同一份代码，一个失败另一个也失败
- `--changed` 只跑受影响的包，有用例
- 外部插件加的子命令出现在输出里，标明来源；和内置的重名时报错
- `--json` 里每条子命令有名字、来源、结果

## 阶段 3：explain + info {#phase-3}

**explain**：

1. `@ruleo/eslint-config` 导出规则数据。现在规则目录在 `test/rule-catalog.ts`、中文说明在 `test/rule-descriptions.zh.json`、正反例在 `test/fixtures/examples/`，都在测试目录里，要挪进 `src/` 或在构建时生成数据文件，并加进 `exports`。文档站的 `docs/.vitepress/loaders/rules.data.ts` 改读同一份数据
2. `@ruleo/depcruise-config` 导出每条规则的 `comment`（报错就是改法）
3. `pnpm ruleo explain <规则名>` 按规则名在两份数据里查；项目没装对应的包时报错，第一行写要装什么

**info**：输出项目类型、用了哪些层、分层表、目录约定，打开 `info` 扩展点。

**info 已完成**（`explain` 还没开始）。定下来的做法，以及和上面的计划不一样的地方：

- `info` 和 `check` 一样是一次可以执行几条子命令的命令，内核没有改。内置两条：`info project`（仓库形态和每个包）、`info layers`（分层表和目录约定）；外部插件用 `subcommands.info` 加自己的内容，重名报 `SUBCOMMAND_CONFLICT`
- 「用了哪些层」指架构分层：预设的每一层标出目录在项目里建了没有。create 模板的层当时给不了，`create-ruleo` 生成项目时不记录用了哪个模板和哪些层（2026-12-26 起模板名和来源记在 `ruleo.config.ts` 的 `template`，见 [修订](/design/decisions/ruleo-cli#revision-template-config)）
- 「目录约定」和分层表是同一份数据，并在 `info layers` 里，没有单独成项
- 分层表不在 CLI 里，也不依赖共享包：`info layers` 加载包目录下的 `.dependency-cruiser.*`，再从它的位置解析出项目装的 `@ruleo/depcruise-config`，调新导出的 [`describeConfig`](/reference/depcheck/common#describe)。给出的是生效的配置，改了 `sourceDirectory`、关掉的规则都算数。为此 `@ruleo/depcruise-config` 的每一层加了 `description`、预设加了 `conventions`
- 「识别项目类型」一开始没有做成内核服务，放在插件里：当时只有 `info project` 一个使用者。做 `generate` 时有了第二个，提成了 `WorkspacePackage.framework`（`src/core/services/workspace.ts`），规则没变
- 项目类型只有仓库形态和每个包的框架，不判断应用还是库：没有可靠的依据
- monorepo 里不按 cwd 收窄，也没有 `--package`：在哪运行给的都是整个仓库
- `--json` 的字段类型在 `src/plugins/info/types.ts`，没有从公开入口导出：公开入口只转发 `api/`，对外的范围留到阶段 5
- 测试里要用 `@ruleo/depcruise-config`，所以它是 `@ruleo/cli` 的 devDependency（不是 `dependencies`）；临时项目里把它链接进 `node_modules`，和使用方装了它一样
- 文字输出拆成几张窄表（`info project`：包、脚本；`info layers`：分层、可以引用、其他约定），每行不超过 100 列，长的说明按词折行（中文分词用 Node 自带的 `Intl.Segmenter`）。一开始是一张四列的宽表，实际输出有一半的行超过 100 列，终端里一折行就散了。宽度是固定值，不读终端的列数：管道那头、文档里的例子看到的要和终端里一样
- 颜色是内核加的开关（`mode.color`，`src/core/io.ts` 的 `shouldColor`），不是 `info` 自己判断：`check` 的状态行用的是同一个

**完成标准**：

- 规则目录里的每条规则都能 `explain`（测试逐条跑一遍）
- 文档站「Lint 规则」页和 `explain` 读的是同一份数据
- `info --json` 的字段有类型，外部插件加的字段标明来源

## 阶段 4：ai（原 sync）+ skill {#phase-4}

**`ai` 已完成，取代了下面计划的 `sync`**；skill 写好了（`skills/ruleo/`），还不能自动装进使用方项目，见 [CLI 与 skill 的进展](/design/decisions/cli-skills#progress-skill)。为什么、和计划不一样的地方见决策的 [修订](/design/decisions/ruleo-cli#revision-ai)：

- 内容来自一个独立的团队仓库（`pnpm ruleo ai init <仓库>`），不是各插件；写进五个 AI 工具（Claude Code、Cursor、GitHub Copilot、Codex、Antigravity），除了说明和 skill 还有 MCP 和 hooks
- 后来加上了按工具卸载、固定版本、角色、hooks、自动同步和推回，见 [修订](/design/decisions/ruleo-cli#revision-ai-team)
- `AGENTS.md` 的区域只给没有规则目录的 Codex 用；没有区域时加在末尾，不报错
- 没有 `check sync`：生成的文件在项目之外或被 exclude 掉，CI 里没有接入，查不了；本地用 `pnpm ruleo ai`（`status`）看还差什么，有差别时退出码 1
- 插件附带说明和 skill 的扩展点还没开：以后作为 `ai` 的另一个来源

下面是原来的计划，留作对照：

**做什么**：

1. `pnpm ruleo sync` 把各插件给 agent 的说明写进 `AGENTS.md` 里一段有标记的区域，标记外的内容不动；没有这段区域时报错，第一行说明怎么加
2. 把 `skills/` 下的 skill 放进使用方项目的 `.claude/skills/`
3. 写 skill：一个总的 skill 只做索引（遇到什么情况 → 用哪个命令），需要多步判断的流程单独成 skill（第一个是 `turbo-discover`，流程见 [CLI 与 skill](/design/decisions/cli-skills#待定-一个-skill-还是按场景拆)）
4. `check` 加一项 `check sync`：`AGENTS.md` 里的区域或 skill 过期时失败，提示运行 `pnpm ruleo sync`
5. 打开 `sync` 扩展点：外部插件可以附带自己的说明和 skill

**完成标准**：

- 测试：skill 里提到的每个命令和参数在 CLI 里存在
- `sync` 运行两次结果相同；区域外的手写内容不受影响
- 模板仓库跟着改（不在本仓库）：加 `@ruleo/cli`、`ruleo.config.ts`、`AGENTS.md` 里的区域；原来写在模板 `AGENTS.md` 里的路由约定等说明，挪到对应插件里由 `sync` 生成（对应 TODO 的 [路由约定抽成团队技能](/todo#routing-skill)）

## 阶段 5：插件 API 对外 {#phase-5}

**做什么**：

1. `test/package.test.ts`：打包后装进临时项目，同时装一个打包好的外部插件（模拟 npm 包），真实运行
2. 插件把 `@ruleo/cli` 写成 peer 依赖；CLI 加载时检查 `apiVersion`，不兼容时报错，第一行写插件要升到哪个版本
3. 加载耗时的守护：每个内置插件加一个测试，加载入口后检查实际加载了哪些模块，不能出现只有 `run` 才用得到的依赖
4. 文档：[写一个插件](./plugins)、[插件 API](./plugin-api) 已经有了，对外以后去掉「实验性」的说明

**完成标准**：

- 外部插件（本地 `.ts` 和 npm 包两种）都有端到端用例
- 故意在插件入口顶层引入重依赖时，守护测试失败

## 文档要同步的 {#docs}

随阶段推进更新，不要等到最后：

| 什么时候  | 改什么                                                                                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 阶段 1    | 上面的迁移清单；`CLAUDE.md` 的目录结构和常用命令（`pnpm turbo:discover` → `pnpm ruleo turbo-discover`）                           |
| 阶段 1    | 决策 [ruleo CLI](/design/decisions/ruleo-cli) 改为「试验中」，补上具体文件；[turbo 配置](/design/decisions/turbo-discover) 改包名 |
| 阶段 2、3 | [使用](./usage)（每个命令怎么用）、[命令参考](./reference)（每个命令的参数和输出）；新增命令时还有 [命令一览](./#commands)        |
| 阶段 4    | 决策 [CLI 与 skill](/design/decisions/cli-skills) 改为「已采纳」；模板仓库的 `AGENTS.md`                                          |
| 阶段 5    | [写一个插件](./plugins)、[插件 API](./plugin-api) 去掉「实验性」的说明；删掉本页                                                  |

## 之后的命令 {#later}

第一版完成后按需要加，每个都是一个内置插件。已经加了的：`run`（列出、搜索、运行各包的脚本，见决策的 [修订](/design/decisions/ruleo-cli#revision-run)）、`deps`（升级依赖、提取到 catalog，见 [修订](/design/decisions/ruleo-cli#revision-deps)）、`generate`（按模板仓库里的生成器新建代码，见 [修订](/design/decisions/ruleo-cli#revision-generate)）、`self-update` 和 `changelog`（更新 ruleo 自己，见 [修订](/design/decisions/ruleo-cli#revision-update)）。还没加的：

| 命令       | 做什么                                           | 什么时候值得做                       |
| ---------- | ------------------------------------------------ | ------------------------------------ |
| `doctor`   | 环境、hooks、生成文件是否过期，插件加载耗时      | 有人第二次问「为什么我这里跑不起来」 |
| `add <层>` | 给已有项目补模板的一层                           | 模板的层稳定以后                     |
| `gen api`  | 由 OpenAPI 生成 DTO 类型和 MSW handlers          | 有后端提供 OpenAPI 的项目要用        |
| `upgrade`  | 已生成的项目跟上新约定                           | 生成的项目多起来、约定第一次大改     |
| `release`  | 记录变更 → 算版本号 → changelog → `pnpm publish` | `@ruleo/*` 准备第一次发布前          |

## 待定事项 {#open}

实施过程中要拍板的，定了以后写进决策或本页：

- ~~参数解析用 `parseArgs` 还是引入库（阶段 0）~~：用 `node:util` 的 `parseArgs`，但只用来分词（非 strict、要 tokens），校验自己做。原先选 citty 是为了它的 lazy command，但它列帮助时会 import 每个子命令拿说明，`--help` 等于全部加载；懒加载改由插件 API 自己做（声明随插件入口加载，`run: () => import(…)` 到执行时才加载），和用哪个解析库无关。先试过 strict 模式加「把英文报错换成中文」，后来位置参数、数字、可选值、相近名字提示、稳定的 `code` 都要自己查，而且依赖 Node 报错的文字，改成了现在的做法（见决策的 [修订](/design/decisions/ruleo-cli#revision-kernel)）。插件 API 不暴露解析库的类型，以后换库不影响插件
- ~~配置用原生类型擦除还是 jiti 加载（阶段 0）~~：用 Node 原生类型擦除，与仓库里其他 TS 配置的约定一致（相对导入带 `.ts`、只能用可擦除语法）
- ~~CLI 自己是否开启 Node 的编译缓存~~：开，`bin.ts` 在加载内核之前调用 `enableCompileCache()`。发布的产物带 TS 配置和插件时 `--help` 从 40 ms 降到 26 ms。仓库里直接跑 `src/bin.ts` 约 47 ms：入口本身是 TS，加载类型擦除器的十几毫秒发生在打开缓存之前，省不掉
- ~~`--changed` 怎么算受影响的包（阶段 2）~~：相对主分支的分叉点；不属于任何子包的文件改了算全部，`*.md` 除外。规则和实测 turbo 的对照见 [插件 API](./plugin-api#affected)
- ~~命令怎么调用~~：`pnpm repo` 会被 pnpm 转给 `npm repo`，命令名改成 `ruleo`（见 [总览](#overview)）。以后正式定名时，名字不能和 pnpm 的命令重名
- 在 Node 22 上跑一遍测试：`fs.globSync` 的 `exclude` 数组、`module.registerHooks` 都在 `engines` 的范围内，但目前只在 Node 24.22 上跑过
- `check` 的 `Issue` 第二步（解析成文件、行号、规则名、改法）还没做，先做哪几个工具也没定。现在调的是各包的脚本，拿不到工具的 JSON 输出；要做就得绕开脚本直接调工具，怎么保证和 `pnpm verify` 一致要先想清楚
- 规则数据从测试目录挪出来的方式：挪源码还是构建时生成（阶段 3）
- `info` 要不要给 create 模板的层：现在给不了，生成的项目里没有记录。做 `add <层>` 时一起定
- `info` 的分层表和文档站预设页的分层表（`docs/reference/depcheck/vue.md`、`react.md`）现在是两份：前者来自预设里的数据，后者手写。要不要让文档页也读 `describeConfig`，和 `explain` 的规则数据一起考虑
- 要不要支持声明式命令：在 `ruleo.config.ts` 里写「命令名、描述、参数 → 脚本」，不用写插件代码（参考 Rush 的 `command-line.json`）。好处是多数团队命令用不着插件 API；代价是又多一种写法
