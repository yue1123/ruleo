# ruleo CLI 实施方案

本页把 [ruleo CLI 的架构决策](/design/decisions/ruleo-cli) 拆成可以一步步落地的任务：做什么、按什么顺序、做到什么程度算完成。为什么这样设计看决策，这里不重复。

全部实现以后，本页改写成「维护 ruleo CLI」，和 [维护 create-ruleo](./create) 一样只讲目录结构和设计约束。

## 总览 {#overview}

新建 `packages/cli`（包名 `@ruleo/cli`，命令 `repo`），分六个阶段实现：

```mermaid
flowchart LR
  p0[阶段 0<br/>准备] --> p1[阶段 1<br/>内核 + 迁入 turbo-discover]
  p1 --> p2[阶段 2<br/>check]
  p1 --> p3[阶段 3<br/>explain + info]
  p2 --> p4[阶段 4<br/>sync + skill]
  p3 --> p4
  p4 --> p5[阶段 5<br/>插件 API 对外]
  class p1 ghHit
```

阶段 1 最关键：内核和插件 API 在这一步成形，后面的命令都是往里加插件。阶段 2、3 互不依赖，可以同时做。

**这次做的**：内核、插件机制、`check`、`explain`、`info`、`sync`、`turbo-discover`，以及给 agent 的 skill。

**这次不做的**：

| 不做                                                | 原因或去向                                  |
| --------------------------------------------------- | ------------------------------------------- |
| TUI                                                 | 决策里定了暂不做                            |
| 插件改写内置功能                                    | 决策里定了不允许                            |
| `doctor`、`add`、`gen api`、`upgrade`、`release`    | 第一版之后按需要加，见 [之后的命令](#later) |
| 声明式命令（在 `ruleo.config.ts` 里写命令名 → 脚本） | 还没定，见 [待定事项](#open)                |

## 实现时要对照的约束 {#constraints}

从决策里摘出来的硬约束，每个阶段的代码评审都按这张表过一遍：

| 方面         | 约束                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------- |
| 调用         | 装成 devDependency，一律写 `pnpm repo <命令>`（文档、skill、`AGENTS.md`、报错提示里都是）          |
| 交互         | 没有 TTY 时不提问，缺参数直接报错                                                                  |
| 输出         | 每个命令都有 `--json`；退出码 `0` 通过、`1` 发现问题、`2` 命令本身出错；报错第一行是一句完整的改法 |
| 改文件       | 只给建议不直接改，能确定的改法用 `--patch` 输出 git diff                                           |
| 插件能做的   | 新增命令；往内置命令里加有名字的单项。任何重名都报错                                               |
| 插件不能做的 | 替换、删除、关闭内置命令和单项；拿到内置单项的结果去改；碰内核（输出、参数解析、加载）             |
| 内置插件     | 放在 `src/plugins/<名字>/`，只能引用插件 API 的公开入口，彼此不互相 import                         |
| 插件入口     | 只放声明，重的依赖在 `run` 里动态 import                                                           |
| 依赖         | 不把 ESLint、dependency-cruiser、turbo 这些要调用的工具放进 `dependencies`，用项目里装的           |
| 报错         | 用 `RepoError`（照 `CreateError`、`ConventionsError` 的写法），第一行是改法                        |

## 包结构 {#structure}

```
packages/cli/
├── src/
│   ├── cli.ts              # 入口：读配置 → 加载插件 → 分发命令；只做组装
│   ├── index.ts            # 插件 API 的唯一公开入口：defineConfig、definePlugin、类型
│   ├── core/
│   │   ├── config.ts       # 从 cwd 往上找 ruleo.config.ts 并加载
│   │   ├── registry.ts     # 注册命令和单项，检查重名，记录每一项来自哪个插件
│   │   ├── args.ts         # 按命令声明的 args 解析参数、生成 --help
│   │   ├── output.ts       # 文字 / --json、退出码、来源标注
│   │   ├── api-version.ts  # 检查插件声明的 API 版本
│   │   ├── errors.ts       # RepoError
│   │   └── services/       # 内核服务，经上下文交给插件
│   │       ├── project.ts    # 识别项目：类型、用了哪些层
│   │       ├── workspace.ts  # 列出 workspace 里的包
│   │       ├── changed.ts    # 算这次改动影响到哪些包
│   │       └── tools.ts      # 运行项目里装的工具和脚本
│   └── plugins/            # 内置插件，注册方式和外部插件完全一样
│       ├── index.ts        # 内置插件列表
│       ├── turbo-discover/
│       ├── check/
│       ├── explain/
│       ├── info/
│       └── sync/
├── skills/                 # 随包发布的 skill 源文件，由 sync 放进使用方项目
└── test/
```

`core/` 和 `plugins/` 的边界用本包的依赖检查（或 `eslint.config.ts` 里的 `no-restricted-imports`）守着：`plugins/**` 只能引用 `src/index.ts`，不能引用 `core/**` 和其他插件的目录。

## 插件 API 草案 {#plugin-api}

第一版只需要能写出 `turbo-discover` 和 `check` 两个内置插件，下面是起点，实现时以代码为准：

```ts
import { definePlugin } from '@ruleo/cli'

export const example = definePlugin({
  name: 'example',
  apiVersion: 1,
  commands: {
    'example:hello': {
      description: '一句话说明',
      args: { name: { type: 'string', required: true, description: '参数说明' } },
      run: () => import('./hello.ts'), // 模块导出 run(context)
    },
  },
  // 往内置命令里加单项，名字带上命令前缀
  check: [{ name: 'check.example', description: '…', run: () => import('./check.ts') }],
})
```

`run` 拿到的上下文和返回的结果：

```ts
interface RunContext {
  args: Record<string, unknown>
  cwd: string
  project: ProjectService // 项目类型、层
  workspace: WorkspaceService // 包列表
  changed: ChangedService // --changed 时影响到的包
  tools: ToolService // 运行项目里的工具
}

interface Issue {
  message: string // 第一句是改法
  file?: string
  line?: number
  rule?: string
}

interface Result {
  ok: boolean
  issues?: Issue[]
  data?: unknown // --json 原样输出
  patch?: string // --patch 时输出的 git diff
}
```

内核负责把 `Result` 输出成文字或 JSON、标上来源（是哪个插件的哪一项）、决定退出码；插件抛出的异常一律当作退出码 `2`。

扩展点第一版只开 `check`，`info`、`sync` 的扩展点在阶段 3、4 做这两个命令时再加。

## 阶段 0：准备 {#phase-0}

| 任务                                                                                                                 | 完成标准                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `turbo-discover` 的人工判断支持写原因（`{ "category": "side-effect", "reason": "…" }`）                              | 有用例，旧写法照样能用                                                        |
| 修正 `turbo-discover` 输出的两处措辞：有建议时第一行仍写「没有发现问题」；写了 `--outDir` 时依据仍写「按默认值推断」 | 有用例                                                                        |
| 选参数解析方式：`node:util` 的 `parseArgs`（`turbo-discover`、`create` 在用）还是引入库                              | 要能按命令的 `args` 声明生成 `--help`、支持子命令；结论写进 [待定事项](#open) |
| 选配置加载方式：Node 原生类型擦除还是 jiti                                                                           | 两者耗时差不多（见决策的「启动开销」），按兼容性和报错信息选                  |
| `risky-paths` 加上 `**/ruleo.config.*`                                                                                | `configs/lefthook-config` 里有「拦下」和「放行」的端到端用例                  |

前两项是 [CLI 与 skill](/design/decisions/cli-skills#开工前要先做的事) 里列的，agent 会直接读这些输出，迁入之前先改好。

## 阶段 1：内核 + 迁入 turbo-discover {#phase-1}

**做什么**：

1. 按 [新增一个共享包](./new-package) 建 `packages/cli`：`bin` 是 `repo`，`exports` 指向 `src/index.ts`，`publishConfig` 指向 `dist/`
2. 实现 `core/`：读配置、注册表、参数解析和 `--help`、输出、`RepoError`、API 版本检查；内核服务先只做 `workspace`
3. 把 `packages/turbo-discover` 的源码和测试搬进 `src/plugins/turbo-discover/`，命令变成 `pnpm repo turbo-discover`，参数不变（`--check`、`--json`、`--verbose`）
4. 根目录的 `turbo:check`、`turbo:discover` 改成调用 `repo`，删除 `packages/turbo-discover`
5. 顺带实现决策里提议的 `--patch`（见 [CLI 与 skill](/design/decisions/cli-skills#提议-建议和改法用-git-diff-格式输出)），这是第一个用到 `Result.patch` 的地方

**完成标准**：

- `pnpm verify` 通过，`//#turbo:check` 调用的是 `repo`
- `pnpm repo --help` 列出命令和来源；`pnpm repo --help --json` 输出结构化的命令列表
- 内核的用例：命令重名、单项重名、插件 API 版本不兼容、配置文件写错时，都报 `RepoError`，退出码 `2`，第一行是改法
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

**做什么**：

1. 把 verify 的各项拆成有名字的单项：`check.typecheck`、`check.lint`、`check.depcheck`、`check.knip`、`check.test`、`check.turbo`
2. 实现内核服务 `tools`（调用项目里的脚本和工具）和 `changed`（`--changed` 时只查这次改动影响到的包，做法参考 `configs/lefthook-config/src/scripts/typecheck.sh` 的 `--filter=...{./目录}`）
3. 打开 `check` 扩展点，外部插件可以往里加单项

**输出的结构化程度分两步**：

| 步骤 | 每个单项给出什么                                                                                |
| ---- | ----------------------------------------------------------------------------------------------- |
| 先   | 通过 / 失败、出错的包、工具的原始输出（和 `pnpm verify` 的信息量一样，但格式统一、能 `--json`） |
| 后   | 解析成 `Issue`（文件、行号、规则名、改法），工具有 JSON 输出的先做（ESLint、oxlint、depcruise） |

**完成标准**：

- `pnpm repo check` 的结果和 `pnpm verify` 一致：同一份代码，一个失败另一个也失败
- `--changed` 只跑受影响的包，有用例
- 外部插件加的单项出现在输出里，标明来源；和内置单项重名时报错
- `--json` 里每个单项有名字、来源、结果

## 阶段 3：explain + info {#phase-3}

**explain**：

1. `@ruleo/eslint-config` 导出规则数据。现在规则目录在 `test/rule-catalog.ts`、中文说明在 `test/rule-descriptions.zh.json`、正反例在 `test/fixtures/examples/`，都在测试目录里，要挪进 `src/` 或在构建时生成数据文件，并加进 `exports`。文档站的 `docs/.vitepress/loaders/rules.data.ts` 改读同一份数据
2. `@ruleo/depcruise-config` 导出每条规则的 `comment`（报错就是改法）
3. `pnpm repo explain <规则名>` 按规则名在两份数据里查；项目没装对应的包时报错，第一行写要装什么

**info**：输出项目类型、用了哪些层、分层表、目录约定，打开 `info` 扩展点。

**完成标准**：

- 规则目录里的每条规则都能 `explain`（测试逐条跑一遍）
- 文档站「Lint 规则」页和 `explain` 读的是同一份数据
- `info --json` 的字段有类型，外部插件加的字段标明来源

## 阶段 4：sync + skill {#phase-4}

**做什么**：

1. `pnpm repo sync` 把各插件给 agent 的说明写进 `AGENTS.md` 里一段有标记的区域，标记外的内容不动；没有这段区域时报错，第一行说明怎么加
2. 把 `skills/` 下的 skill 放进使用方项目的 `.claude/skills/`
3. 写 skill：一个总的 skill 只做索引（遇到什么情况 → 用哪个命令），需要多步判断的流程单独成 skill（第一个是 `turbo-discover`，流程见 [CLI 与 skill](/design/decisions/cli-skills#待定-一个-skill-还是按场景拆)）
4. `check` 加一项 `check.sync`：`AGENTS.md` 里的区域或 skill 过期时失败，提示运行 `pnpm repo sync`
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
4. 文档：指南「写一个插件」、参考「插件 API」，标明 1.0 之前是实验性的

**完成标准**：

- 外部插件（本地 `.ts` 和 npm 包两种）都有端到端用例
- 故意在插件入口顶层引入重依赖时，守护测试失败

## 测试的写法 {#tests}

和仓库里其他包一样，按 [在仓库里开发：测试的写法](./#testing) 真实运行：

| 层     | 测什么                                                      | 怎么测                                     |
| ------ | ----------------------------------------------------------- | ------------------------------------------ |
| 内核   | 注册表重名、参数解析、输出格式、退出码、报错第一行          | 单元测试，直接调用                         |
| 插件   | 每个内置插件的行为                                          | 用假的上下文调用 `run`，不起进程           |
| 端到端 | 读配置、加载本地和 npm 插件、真实运行命令                   | 临时项目里真实运行 `repo`                  |
| 守护   | 内置插件只用公开入口、插件入口不带重依赖、skill 和 CLI 一致 | 依赖检查 + 专门的测试                      |
| 发布   | 打包后的产物和源码行为一致                                  | `package.test.ts`，照 `vite-config` 的写法 |

## 文档要同步的 {#docs}

随阶段推进更新，不要等到最后：

| 什么时候  | 改什么                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 阶段 1    | 上面的迁移清单；`CLAUDE.md` 的目录结构和常用命令（`pnpm turbo:discover` → `pnpm repo turbo-discover`）                          |
| 阶段 1    | 决策 [ruleo CLI](/design/decisions/ruleo-cli) 改为「试验中」，补上具体文件；[turbo 配置](/design/decisions/turbo-discover) 改包名 |
| 阶段 2、3 | 新建指南 `docs/guide/repo/`（概览、日常使用）、参考 `docs/reference/repo/`（每个命令的参数和输出）                              |
| 阶段 4    | 决策 [CLI 与 skill](/design/decisions/cli-skills) 改为「已采纳」；模板仓库的 `AGENTS.md`                                        |
| 阶段 5    | 指南「写一个插件」、参考「插件 API」；本页改写成「维护 ruleo CLI」                                                               |

## 之后的命令 {#later}

第一版完成后按需要加，每个都是一个内置插件：

| 命令       | 做什么                                           | 什么时候值得做                       |
| ---------- | ------------------------------------------------ | ------------------------------------ |
| `doctor`   | 环境、hooks、生成文件是否过期，插件加载耗时      | 有人第二次问「为什么我这里跑不起来」 |
| `add <层>` | 给已有项目补模板的一层                           | 模板的层稳定以后                     |
| `gen api`  | 由 OpenAPI 生成 DTO 类型和 MSW handlers          | 有后端提供 OpenAPI 的项目要用        |
| `upgrade`  | 已生成的项目跟上新约定                           | 生成的项目多起来、约定第一次大改     |
| `release`  | 记录变更 → 算版本号 → changelog → `pnpm publish` | `@ruleo/*` 准备第一次发布前           |

## 待定事项 {#open}

实施过程中要拍板的，定了以后写进决策或本页：

- 参数解析用 `parseArgs` 还是引入库（阶段 0）
- 配置用原生类型擦除还是 jiti 加载（阶段 0）
- CLI 自己是否开启 Node 的编译缓存（实测 50 个插件从 51 ms 降到 31 ms）
- `check` 的 `Issue` 第二步先做哪几个工具（阶段 2）
- 规则数据从测试目录挪出来的方式：挪源码还是构建时生成（阶段 3）
- 要不要支持声明式命令：在 `ruleo.config.ts` 里写「命令名、描述、参数 → 脚本」，不用写插件代码（参考 Rush 的 `command-line.json`）。好处是多数团队命令用不着插件 API；代价是又多一种写法
