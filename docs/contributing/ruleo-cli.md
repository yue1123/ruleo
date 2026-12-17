# ruleo CLI 实施方案

本页把 [ruleo CLI 的架构决策](/design/decisions/ruleo-cli) 拆成可以一步步落地的任务：做什么、按什么顺序、做到什么程度算完成。为什么这样设计看决策，这里不重复。

全部实现以后，本页改写成「维护 ruleo CLI」，和 [维护 create-ruleo](./create) 一样只讲目录结构和设计约束。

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

| 阶段 | 内容                       | 状态                        |
| ---- | -------------------------- | --------------------------- |
| 0    | 准备                       | 已完成                      |
| 1    | 内核 + 迁入 turbo-discover | 已完成                      |
| 2    | check                      | 已完成（输出只做了第一步）  |
| 3    | explain + info             | info 已完成，explain 未开始 |
| 4    | ai（原 sync）+ skill       | ai 已完成，skill 未开始     |
| 5    | 插件 API 对外              | 未开始                      |

::: warning 命令叫 ruleo，不叫 repo
原来定的命令名是 `repo`，写成 `pnpm repo <命令>`。实测跑不到我们的 CLI：pnpm 把 `repo` 当成自己的命令转给 `npm repo`（打开某个 npm 包的仓库主页），`package.json` 里写同名脚本也盖不掉。所以 bin 改成了 `ruleo`；包名 `@ruleo/cli`、配置文件 `ruleo.config.ts`、环境变量 `RULEO_DEBUG` 没有跟着改。见决策的 [修订](/design/decisions/ruleo-cli#revision-ruleo)。
:::

**这次做的**：内核、插件机制、`check`、`explain`、`info`、`ai`（取代原计划的 `sync`）、`turbo-discover`，以及给 agent 的 skill。不在阶段里、另外加了的：`run`（搜索、运行各包的脚本）、`generate`（按模板仓库里的生成器新建代码），见 [之后的命令](#later)。

**这次不做的**：

| 不做                                                | 原因或去向                                  |
| --------------------------------------------------- | ------------------------------------------- |
| TUI                                                 | 决策里定了暂不做                            |
| 插件改写内置功能                                    | 决策里定了不允许                            |
| `doctor`、`add`、`gen api`、`upgrade`、`release`    | 第一版之后按需要加，见 [之后的命令](#later) |
| 声明式命令（在 `ruleo.config.ts` 里写命令名 → 脚本） | 还没定，见 [待定事项](#open)                |

## 实现时要对照的约束 {#constraints}

从决策里摘出来的硬约束，每个阶段的代码评审都按这张表过一遍：

| 方面         | 约束                                                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 调用         | 装成 devDependency，一律写 `pnpm ruleo <命令>`（文档、skill、`AGENTS.md`、报错提示里都是）；`package.json` 的脚本里直接写 `ruleo <命令>`                                                                            |
| 交互         | 没有 TTY 时不提问，缺参数直接报错                                                                                                                                                                                 |
| 输出         | 每个命令都有 `--json`；退出码 `0` 通过、`1` 发现问题、`2` 命令本身出错；报错第一行是一句完整的改法                                                                                                                |
| 改文件       | 只给建议不直接改，能确定的改法用 `--patch` 输出 git diff；例外是 `generate`，它只新建文件、从不改已有的                                                                                                           |
| 插件能做的   | 新增命令；往声明了 `multiple: true` 的命令里加子命令。任何重名都报错                                                                                                                                              |
| 插件不能做的 | 替换、删除、关闭内置命令和子命令；拿到内置检查的结果去改；碰内核（输出、参数解析、加载）                                                                                                                          |
| 内置插件     | 放在 `src/plugins/<名字>/`，只能引用插件 API 的公开入口，彼此不互相 import；要用另一个插件的功能时，由那个插件往命令里加子命令（`check turbo`）                                                                   |
| 插件入口     | 只放声明，重的依赖在 `run` 里动态 import                                                                                                                                                                          |
| 依赖         | 不把 ESLint、dependency-cruiser、turbo 这些要调用的工具放进 `dependencies`，用项目里装的（turbo 是可选的 peer）；运行时要用的库放 `dependencies`，只在用到的 `run` 里动态 import                                  |
| 报错         | 内核用 `CliError`（照 `CreateError`（现在的 `TemplateError`）、`ConventionsError` 的写法；`RepoError` 过不了 unicorn 的缩写检查），第一行是改法，每种报错有稳定的 `code`；插件要告诉使用者怎么改时抛 `UsageError` |

## 包结构 {#structure}

```
packages/cli/
├── src/
│   ├── bin.ts              # 进程外壳：只有这里碰 process（编译缓存、写完再退出、信号、没接住的异常）
│   ├── main.ts             # 内核入口 run(argv, io)：按顺序串起各阶段，返回退出码
│   ├── index.ts            # 公开入口：只转发 api/
│   ├── testing.ts          # 测试入口 @ruleo/cli/testing：runCli、runCommand，不起进程
│   ├── api/                # 插件 API：插件和内核之间的契约，不依赖其他模块
│   │   ├── arguments.ts    # 参数的声明，以及从声明推出的 args 类型
│   │   ├── context.ts      # run 拿到的上下文
│   │   ├── command.ts      # Result、Issue、run 模块的形状
│   │   ├── plugin.ts       # 插件和配置的形状，definePlugin 检查声明用的类型
│   │   ├── errors.ts       # UsageError
│   │   ├── guards.ts、compare.ts、suggest.ts、display-width.ts  # 内核和插件都要用的小工具，见「插件 API」
│   │   └── define.ts       # defineConfig、definePlugin、defineArguments、defineRun
│   ├── core/               # 内核：按执行顺序 config → registry → command-line → run → output
│   │   ├── errors.ts       # CliError，所有报错的 code 和归类
│   │   ├── reserved.ts     # 全局参数
│   │   ├── io.ts           # Io：内核和进程之间的接口
│   │   ├── trace.ts        # --debug 的输出
│   │   ├── usage.ts        # 参数在用法里的写法，报错和帮助共用
│   │   ├── config.ts       # 找 ruleo.config.ts 并加载、检查形状；定仓库根目录
│   │   ├── status.ts       # 各种状态的符号和颜色：结果、运行中的显示、警告和报错共用
│   │   ├── display.ts      # 运行中的显示：画在 stderr 上，结果出来之前清掉
│   │   ├── registry/       # 插件 → 注册表
│   │   │   ├── create.ts       # 注册命令和子命令，检查重名，记录来源和选项
│   │   │   ├── validate.ts     # 检查插件的声明，写错的算到插件头上
│   │   │   └── api-version.ts  # 检查插件声明的 API 版本
│   │   ├── command-line/   # argv → Invocation，只解析不执行；只有这里解析参数
│   │   │   ├── split.ts        # 找出命令名：命令名前面只认全局参数
│   │   │   ├── arguments.ts    # 用 parseArgs 分词，按声明逐个校验
│   │   │   └── parse.ts        # 串起前两步，选出要执行的子命令
│   │   ├── run/            # 执行：插件的 run 模块只在这里加载
│   │   │   ├── execute.ts      # 入口：执行选中的那一条；multiple 的命令几条同时执行
│   │   │   ├── invoke.ts       # 执行一项，把各种失败归类成带 code 的报错
│   │   │   ├── load.ts         # 加载 run 所在的模块（懒加载在这里）
│   │   │   ├── result.ts       # 检查 run 的返回值
│   │   │   ├── concurrent.ts   # 几条子命令并发执行、互不影响
│   │   │   ├── context.ts      # 建上下文
│   │   │   ├── progress.ts     # 上下文的 progress：步骤写在哪一行
│   │   │   ├── console.ts      # 插件运行期间把 console 改写到 stderr
│   │   │   └── outcome.ts      # 一项的执行结果
│   │   ├── output/         # 执行结果 → 要输出的字符串和退出码，不碰进程
│   │   │   ├── render.ts       # 按 --json / --patch 选格式
│   │   │   ├── text.ts、json.ts、patch.ts
│   │   │   ├── help.ts         # --help：只读注册表里的声明
│   │   │   ├── error.ts        # 报错，--debug 时带原因和堆栈
│   │   │   └── exit-code.ts    # 0 通过、1 发现问题、2 命令本身出错
│   │   ├── updates/        # ruleo 自己的新版本
│   │   │   ├── service.ts      # 上下文的 updates：现在的版本、装在哪、最新版本、更新日志
│   │   │   ├── notice.ts       # 命令结果后面的提示：什么时候查、什么时候说
│   │   │   ├── box.ts          # 提示的圆角框，样子照 pnpm
│   │   │   ├── pnpm.ts         # 问 pnpm：最新版本，正在运行的是不是它全局安装的
│   │   │   ├── changelog.ts    # 读随包发布的 CHANGELOG.md
│   │   │   └── state.ts        # ~/.ruleo/update/：前台和后台各写一个文件
│   │   └── services/       # 经上下文交给插件的服务
│   │       ├── workspace.ts    # 仓库里的包
│   │       └── affected.ts     # 这次改动影响到哪些包（check --changed 用）
│   └── plugins/            # 内置插件，注册方式和外部插件完全一样
│       ├── index.ts        # 内置插件列表，顺序就是帮助里命令的顺序
│       ├── check/          # 命令 check（multiple）和内置的子命令
│       │   ├── index.ts        # 声明：共用的参数 --changed，子命令 typecheck / lint / depcheck / knip / test
│       │   ├── script.ts       # 按脚本名运行各包的同名脚本（经 turbo 或逐包 pnpm run），几条子命令共用
│       │   └── typecheck.ts、lint.ts、depcheck.ts、knip.ts、test.ts  # 每条子命令的 run，各一行
│       ├── turbo-discover/ # 命令 turbo-discover，以及子命令 check turbo
│       │   ├── index.ts        # 声明
│       │   ├── run.ts、check.ts # 命令和 check turbo 的 run
│       │   ├── patch.ts        # --patch：把确定的改法做成 git diff
│       │   └── discover.ts、classify.ts、tools.ts、evaluate.ts、report.ts …  # 发现程序本身
│       ├── info/           # 命令 info（multiple）和内置的子命令
│       │   ├── index.ts        # 声明：子命令 project / layers
│       │   ├── types.ts        # --json 里每条子命令的 data 的类型
│       │   ├── project.ts      # info project：仓库形态和每个包（框架来自内核的 WorkspacePackage.framework）
│       │   ├── layers.ts、depcruise.ts   # info layers：加载包的 .dependency-cruiser.*，向项目里的 @ruleo/depcruise-config 要分层表
│       │   ├── layout.ts       # 文字输出的排版：按显示宽度对齐的表格、折行，每行不超过 100 列
│       │   └── style.ts        # 文字输出的颜色，按用途起名；mode.color 是 false 时原样返回
│       ├── run/            # 命令 run：列出、搜索、运行各包的脚本
│       │   ├── index.ts        # 声明：位置参数 package、script、args
│       │   ├── run.ts          # 列出（--json）、直接运行、打开选择列表，运行时把终端交给 pnpm run
│       │   ├── entries.ts      # 脚本清单，<包>、<脚本> 对应哪一个，写错时的提示
│       │   ├── picker.ts       # 选择列表（@clack/core 的 AutocompletePrompt，画面自己画）
│       │   └── search.ts、color.ts  # 搜索打分、每个包的颜色（上不上色看 mode.color）
│       ├── create/         # 命令 create（也是 pnpm create @ruleo）：从模板仓库的 templates.json 创建项目，见「维护创建项目」
│       │   ├── index.ts        # 声明：位置参数 directory，--template、--source、--ref
│       │   ├── create.ts       # 检查目录 → 确认 git → 拉取 → 选模板 → 生成 → 输出
│       │   ├── prompts.ts      # 没写目录、模板时在终端里问（@clack/prompts）
│       │   └── errors.ts       # CREATE_* 的 code
│       ├── generate/       # 命令 generate：按模板仓库的 generators.json 新建代码
│       │   ├── index.ts        # 声明：命令 generate 和子命令 list（默认）/ new，各自的参数
│       │   ├── list.ts         # generate list 的 run
│       │   ├── new.ts          # generate new 的 run：读模板，串起下面几步
│       │   ├── target.ts、plan.ts、disk.ts  # 生成到哪个包；渲染出哪些文件；看磁盘上有什么、写文件
│       │   ├── repository.ts   # 子命令共用的：拉取模板仓库，读出生成器，合进项目的名字规则
│       │   ├── manifest.ts、types.ts  # 读取并校验 generators.json，解析成 Generator
│       │   ├── names.ts、project-names.ts  # 名字的规则：安全规则、模板的 pattern、ruleo.config.ts 的 generate.names
│       │   ├── variables.ts、template.ts、case.ts  # --set 的校验、占位符的替换、大小写变换
│       │   └── patch.ts、report.ts、errors.ts  # --patch 的 diff、文字输出、报错
│       ├── ai/             # 命令 ai：把团队仓库的 rules、skills、MCP、hooks 同步进各个 AI 工具，也能推回去（参考 teamai-cli）
│       │   ├── index.ts        # 声明：命令 ai 和各条子命令，各自的参数
│       │   ├── init.ts、pull.ts、status.ts、push.ts、approve.ts、auto-sync.ts、role.ts、pin.ts、unpin.ts、install.ts、uninstall.ts  # 每条子命令的 run
│       │   ├── scopes.ts       # 这次处理哪些范围、每个范围里哪些工具在用
│       │   ├── synchronize.ts、background.ts  # pull 和 status 共用的流程；自动同步在后台的那一次 pull
│       │   ├── apply.ts        # 会写工具文件的子命令都经过它，串起下面三步，管账本、脚本目录和 exclude
│       │   ├── desired.ts、plan.ts、write-plan.ts  # 每个文件应该是什么 → 对照磁盘和账本的计划 → 写入
│       │   ├── tools.ts        # 工具描述表：每个工具把规则、skills、MCP、hooks 放在哪、用什么格式（只在这里按工具区分）
│       │   ├── team.ts、roles.ts  # 读团队仓库，写错的一次报全；按角色挑出要发的
│       │   ├── frontmatter.ts、rules.ts、restore.ts  # 规则的 frontmatter（paths:）、按工具渲染、反过来还原
│       │   ├── mcp.ts、mcp-file.ts、toml.ts  # MCP 条目按工具渲染；JSON / TOML 里只改 ruleo 管的
│       │   ├── jsonc.ts、blocks.ts、files.ts  # 读 JSONC 配置；有标记的区域（AGENTS.md、exclude）；先写旁边再改名
│       │   ├── hooks.ts、hook-file.ts、hook-targets.ts  # 团队的 hook 和脚本目录；按工具渲染、合并；写到哪个文件
│       │   ├── skills.ts、executions.ts、skill-targets.ts  # 团队的 skill；里面哪些内容会自动执行；还没同意的不写到哪里
│       │   ├── approvals.ts、pending.ts  # 同意过哪些版本；还没同意的 hook 和 skill，以及给人看的说明
│       │   ├── launcher.ts、lock.ts、sync-log.ts  # 自动同步的入口脚本、锁、上次同步的时间和日志
│       │   ├── push-edits.ts、git-push.ts、secrets.ts  # 推回：要推哪些、还原成什么；合并、提交、推分支；找密钥
│       │   ├── state.ts、ledger.ts、git.ts  # ~/.ruleo/ai/ 下的配置和账本；按账本判断归属、按工具拆开合上；团队仓库的克隆和 exclude
│       │   └── report.ts、types.ts、prompt.ts、paint.ts、visible.ts  # 文字和 --json 的输出；终端里的提问；上色；转义控制字符
│       ├── self-update/    # 命令 self-update 和 changelog；提示不在这里，由内核给
│       └── explain/        # 还没有
├── skills/                 # （以后）随包发布的 skill 源文件，作为 ai 的另一个来源放进使用方项目
└── test/                   # 内核的用例在这一层，内置插件的在 test/<插件>/ 下
```

一条数据流，每一步都能单独调用：

```
argv → split（全局参数 + 命令名）→ 按声明校验 → Invocation → execute → Outcome[] → render → { stdout, stderr, 退出码 }
```

- **只有 `bin.ts` 碰 process**。内核拿到的是 `Io`（cwd、环境变量、怎么写 stdout / stderr、中断信号、终端、把终端交给子进程的 `foreground`），返回退出码；测试里把 `Io` 接到内存里的字符串上，`foreground` 改成用管道起子进程，不用起 ruleo 的进程
- **失败是数据**。几条子命令一起执行时，一条出错只记在它自己的 `Outcome` 上，其他的照常给出结果；每种报错有稳定的 `code`（`core/errors.ts` 的 `ERROR_KINDS`），测试按 `code` 断言
- **stdout 只放内核输出的那一份结果**，整个运行只写一次；日志、调试信息走 stderr
- **执行期间写 stderr 都经过 `display.write`**：运行中的状态画在最下面，直接写会和它叠在一起。`Io` 进 `dispatch` 之前 `stderr` 已经换成它，之后的代码照常写 `io.stderr`

依赖方向由本包 `eslint.config.ts` 守着（`import/no-restricted-paths`），报错会写明能引用哪些模块：

- `CORE_DEPENDENCIES` 列出内核每个模块能引用哪些内核模块（默认拒绝：没列出的一律报错，包括还没登记的新模块）：后面的阶段不被前面的引用；`command-line` 只产出解析结果，不调用 `run`；`run` 和 `output` 不解析参数
- `api/` 不依赖任何模块；内核从 `api/` 引用类型和几个共用的小工具，不经过公开入口；`plugins/` 只能引用公开入口 `src/index.ts`
- 内置插件之间不互相引用：规则按 `src/plugins/` 下的目录生成，新增插件不用改配置
- `test/boundaries.test.ts` 故意写出越界的引用，确认上面每条规则真的会报（规则的路径写错时 lint 不会有任何提示）
- `bin.ts`、`main.ts`、`testing.ts` 是把各阶段串起来的入口，内核和插件都不能反过来引用它们
- `node:util` 的 `parseArgs` 只能在 `core/command-line/` 里用（`@typescript-eslint/no-restricted-imports`；不用 `no-restricted-imports`，免得覆盖共享配置里的同名规则）
- 新增内核模块时在 `CORE_DEPENDENCIES` 里加一行

`bin.ts` 里不能静态引用内核：编译缓存要在加载内核之前打开，静态 import 会先于它执行，所以内核用 `await import('./main.ts')` 加载。

## 插件 API {#plugin-api}

已经实现的部分，以 `src/api/` 的代码为准。为什么是这个形状见决策的 [修订](/design/decisions/ruleo-cli#revision-kernel)。

```ts
// scripts/repo/deploy/index.ts：入口只有声明
import { definePlugin, defineArguments } from '@ruleo/cli'

export interface DeployOptions {
  registry: string
}

// 参数单独写成一个常量：命令的声明引用它，run 模块引用它的类型
export const previewArguments = defineArguments({
  positionals: [{ name: 'app', description: '部署哪个应用', required: true }],
  options: {
    env: {
      type: 'string',
      choices: ['staging', 'production'],
      default: 'staging',
      description: '目标环境',
    },
    'dry-run': { type: 'boolean', short: 'n', description: '只看会做什么' },
  },
})

export const deploy = definePlugin({
  name: 'deploy',
  apiVersion: 1,
  commands: {
    'deploy:preview': {
      description: '把当前分支部署到预览环境',
      args: previewArguments,
      run: () => import('./preview.ts'), // 执行到时才加载
    },
  },
  // 往别的命令里加子命令：第一层是命令名，第二层是子命令名，命令行上写 pnpm ruleo check i18n-keys
  subcommands: {
    check: {
      'i18n-keys': { description: '多语言文案的键是否齐全', run: () => import('./i18n-keys.ts') },
    },
  },
})
```

```ts
// scripts/repo/deploy/preview.ts
import type { DeployOptions, previewArguments } from './index.ts' // 只引类型，运行时不存在

import { defineRun, UsageError } from '@ruleo/cli'

export const run = defineRun<typeof previewArguments, DeployOptions>(
  async ({ args, options, workspace }) => {
    // args.app: string；args.env: 'staging' | 'production'；args['dry-run']?: boolean
    const owner = await workspace.packageOf(args.app)
    if (owner === undefined)
      throw new UsageError(`${args.app} 不在仓库里，写一个 packages/ 下的目录。`)
    return { ok: true, text: `已部署 ${owner.name} 到 ${options.registry}（${args.env}）` }
  },
)
```

```ts
// ruleo.config.ts：工厂的参数类型来自各个 run 声明的选项
export default defineConfig({ plugins: [deploy({ registry: 'https://registry.example' })] })
```

类型由声明推出，写错在编译时报：

- `context.args` 的类型从 `defineArguments` 的声明推出；`run` 指向的模块不是按这条命令的 `args` 写的，报错落在 `run` 那一行
- 插件工厂的参数是各个 `run` 要求的选项的交集；没有 `run` 用到选项时工厂不带参数
- 参数要单独声明成常量：声明和 `run` 写在同一个常量里、`run` 模块再反过来引用它，会成循环引用（TS7022）
- `test/types.test.ts` 守着这些：每个 `@ts-expect-error` 下面一行必须真的报错，由 `pnpm typecheck` 检查

`run` 拿到的上下文（`src/api/context.ts`）和返回的结果（`src/api/command.ts`）：

| 上下文       | 是什么                                                                                                                                                                                                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `args`       | 声明过的参数和位置参数，都按名字取；`multiple` 的命令里，几条子命令拿到的都是命令上共用的那份                                                                                                                                                                                                             |
| `options`    | `ruleo.config.ts` 里传给这个插件的选项                                                                                                                                                                                                                                                                     |
| `cwd`        | 在哪个目录运行的                                                                                                                                                                                                                                                                                          |
| `root`       | 仓库根目录：`ruleo.config.ts` 所在的目录                                                                                                                                                                                                                                                                   |
| `config`     | `ruleo.config.ts` 里 `plugins` 以外的设置（`scriptInfo`、`generate`），已经校验过；没有配置文件时是 `{}`                                                                                                                                                                                                   |
| `mode`       | `json`、`patch`、`debug`、`interactive`（接着终端，且不是 CI 和 agent）、`agent`、`color`（`text` 可以带颜色，见下面）                                                                                                                                                                                    |
| `log`        | `info` / `warn` / `debug`，写到 stderr；`debug` 只在 `--debug` 时输出；几条子命令一起执行时，每行带上自己的全名                                                                                                                                                                                           |
| `progress`   | `progress(说明, 任务, { waiting? })`：执行任务期间在终端里显示正在做什么，返回任务的结果。联网、起子进程这类要等的步骤都包上，见下面                                                                                                                                                                      |
| `env`        | 环境变量。起子进程要改其中几个时用 `{ ...env, 名字: 值 }`，不要读 `process.env`；颜色、agent、CI 看 `mode`                                                                                                                                                                                                |
| `signal`     | Ctrl+C 或进程被终止时触发，传给子进程和请求                                                                                                                                                                                                                                                               |
| `workspace`  | `packages()` 列出仓库里的包（带上 `ruleo.config.ts` 里写的脚本说明 `scriptInfo`），`packageOf(file)` 查文件属于哪个包，`affected()` 算这次改动影响到哪些包，`scriptInfoProblems()` 给出 `scriptInfo` 里对不上的包和脚本（不让 `packages()` 失败，由用说明的命令提示）；第一次调用才读，一次运行只读一次    |
| `self`       | `{ node, script }`：正在运行的这个 ruleo 和 Node 的绝对路径。要在别的时候再运行一次自己（如写进 AI 工具的 hook）时用，不能假定 `PATH` 里找得到                                                                                                                                                             |
| `updates`    | ruleo 自己的版本：`current()` 是正在运行的版本和装在哪（全局、项目、源码），`latest()` 去查最新发布的版本（联网），`updateCommand(version)` 是别的包管理器装的时使用者要运行的更新命令，`changelog(since?)` 读随包发布的更新日志，`markSeen(since)` 记下使用者看过了。检查和提示由内核做，一般的插件用不到 |
| `terminal`   | `{ input, output }`：stdin 和 stdout 都是终端、且不是 CI 和 agent 时才有，否则是 `undefined`。自己读按键（raw mode）时用，调 `foreground` 之前要还原                                                                                                                                                      |
| `foreground` | `foreground(命令, 参数, { cwd })`：把终端交给子进程（stdio 继承），返回它的退出码，被信号结束时是 128 + 信号编号                                                                                                                                                                                          |

上下文里没有运行工具和 git 的服务：插件自己用 `node:child_process` 调用，把 `signal` 传进去。收进上下文的标准是「内核本来就知道」或「几条子命令要共用一份结果」。

要等一会儿的步骤用 `progress` 包上，不然看起来像卡住了：

```ts
const templates = await progress('拉取模板仓库', () => fetchTemplates(url, signal))
```

- 做完、抛错都会自己清掉；成功还是失败看最后的状态行，不用再报一次。没有人在看时（管道、agent、CI）只执行任务，什么都不写，插件不用判断
- `multiple` 的命令里，每条子命令内核已经给了一行，`progress` 的说明写在它后面；不写也看得到它在跑。其他命令不写 `progress` 就什么都不显示：内核不知道你什么时候要提问
- 任务里不能提问（`terminal`），画面会叠在一起：提问放在两次 `progress` 之间。`foreground` 可以，内核会先收起来
- 任务不能是同步的（`spawnSync`、`execFileSync`）：事件循环卡住，显示不出来，Ctrl+C 也没有反应
- 还没轮到、在等别的先做完时写 `{ waiting: true }`，显示成 `·`，不转圈

`log.warn` 打过警告的，通过了状态行也是 `⚠`；退出码和 `--json` 不变。

`mode.color` 说的是 `text` 能不能带颜色（什么时候是 true 见 [参考](/reference/ruleo#color)）。状态行内核自己上色；正文要上色的插件照下面的写法，`mode.color` 是 false 时一个颜色码都不能有，这时读它的是管道那头的程序或者 agent：

```ts
import { styleText } from 'node:util'

// validateStream: false：要不要上色内核已经判断过了，不让 Node 再去看 process.stdout（测试里它没接着终端）
const cyan = (text: string) =>
  mode.color ? styleText('cyan', text, { validateStream: false }) : text
```

对齐、折行按不带颜色码的文字算，颜色最后加（`src/plugins/info/layout.ts` 是这样做的）；宽度用下面的 `displayWidth`。正文里分了段（中间有空行）的，内核会在它和下一项之间也空一行。

除了声明用的 `define*` 和 `UsageError`，入口还导出四个内核和内置插件都在用的小工具，行为要和内核一致的地方用它们，不要另写一份：

| 导出             | 做什么                                                                      |
| ---------------- | --------------------------------------------------------------------------- |
| `suggestion`     | 名字写错时拼进报错的「，你是不是想写 xxx」，没有相近的是空字符串            |
| `displayWidth`   | 文字在终端里占几列：中日韩文字、全角符号和 emoji 占两列                     |
| `compareStrings` | 按码点比较字符串，排序结果不随机器的语言环境变                              |
| `isRecord`       | 是不是能按键取值的普通对象（数组不算），读 `manifest`、解析出来的 JSON 时用 |

往里加要慎重：对外是 API，改了就影响外部插件。只放几个插件和内核都要用、行为又必须一致的。

```ts
interface Result {
  ok: boolean // false 时退出码 1
  issues?: Issue[] // 每条：message（第一句是改法）、file、line、rule
  data?: unknown // --json 时原样输出
  text?: string // 文字模式下的正文；不写时只有一行状态和 issues
  patch?: string // --patch 时输出的 git diff
  exitCode?: number // 设了就按它退出（0–255），不输出状态行；multiple 的命令里的子命令不能设
}
```

内核负责把 `Result` 输出成文字或 JSON、标上来源（是哪个插件的哪一项）、决定退出码。`run` 抛出 `UsageError` 时原样输出它的 message（使用者能修的错），抛出别的异常算插件出错；两种都是退出码 `2`。

**子命令**：内核里只有两种命令，普通命令写 `run`；带子命令的命令写 `subcommands`，自己不带 `run`，命令行上写 `pnpm ruleo <命令> <子命令> [参数]`。带子命令的命令有两种声明，注册、解析、执行走的是同一套。

默认每次只执行一条，每条子命令有自己的参数声明，`context.args` 按它推出类型；`default` 指定只写命令名时执行哪一条（`ai`、`generate` 是这样）：

```ts
export const publishArguments = defineArguments({
  positionals: [{ name: 'app', description: '发布哪个应用', required: true }],
  options: { tag: { type: 'string', default: 'latest', description: '发布到哪个 tag' } },
})

export const release = definePlugin({
  name: 'release',
  apiVersion: 1,
  commands: {
    release: {
      description: '发布相关的操作',
      default: 'status', // pnpm ruleo release 等于 pnpm ruleo release status；不写时要求写子命令
      subcommands: {
        publish: {
          description: '发布一个应用',
          args: publishArguments,
          run: () => import('./publish.ts'), // defineRun<typeof publishArguments>(…)
        },
        status: { description: '各应用最近一次发布的版本', run: () => import('./status.ts') },
      },
    },
  },
})
```

写了 `multiple: true` 的，一次可以执行几条：不写子命令时全部执行，`pnpm ruleo audit links` 只执行写了名字的；参数写在命令上、几条共用；别的插件能往里加。`check`、`info` 就是这样声明的，以后汇总各插件内容的命令照这个写：

```ts
export const auditArguments = defineArguments({
  options: { strict: { type: 'boolean', description: '警告也算问题' } },
})

export const audit = definePlugin({
  name: 'audit',
  apiVersion: 1,
  commands: {
    audit: {
      description: '发布前的审查',
      multiple: true,
      args: auditArguments, // 几条共用，子命令上不能再写 args
      subcommands: {
        links: { description: '文档里的链接打得开', run: () => import('./links.ts') }, // defineRun<typeof auditArguments>(…)
        licenses: { description: '依赖的许可证', run: () => import('./licenses.ts') },
      },
    },
  },
})
```

| 约定                   | 每次只执行一条（默认）                                                                            | 一次可以执行几条（`multiple: true`）                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 不写子命令时           | 执行 `default` 那一条；没写 `default` 时报 `MISSING_SUBCOMMAND`                                   | 全部执行，不能写 `default`                                                                  |
| 参数                   | 写在子命令上，命令上不能写；写了别的子命令的参数报 `UNKNOWN_OPTION`，报错里说是谁的               | 写在命令上，子命令上不能写；不能有位置参数（位置参数是子命令的名字）                        |
| 子命令名写在哪         | 紧跟在命令名后面，中间只能有全局参数；写到参数后面时报 `OPTION_BEFORE_SUBCOMMAND`，给出改好的命令 | 命令名后面哪里都行：参数是共用的，不用先知道选了谁就能分词                                  |
| 执行                   | 和普通命令一样，可以设 `exitCode`；出错就是整个命令出错                                           | 并发执行、结果按固定的顺序给出；一条出错只算在它头上；不能设 `exitCode`，只选了一条时也一样 |
| 别的插件能不能往里加   | 不能，报 `SUBCOMMAND_TARGET_INVALID`                                                              | 能，写在插件顶层的 `subcommands` 里；和已有的重名报 `SUBCOMMAND_CONFLICT`                   |
| `subcommands` 能不能空 | 不能                                                                                              | 能写成 `{}`：子命令都由别的插件加                                                           |

两种都一样的：

| 约定     | 内容                                                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 命令本身 | 不能有自己的 `run`；声明写错在注册时报 `PLUGIN_INVALID`，算到插件头上                                                                                                                   |
| 子命令名 | 和命令名同样的规则；子命令下面不再分子命令                                                                                                                                              |
| 名字     | 全名是 `命令 子命令`（中间一个空格）：`--json` 的 `name`、文字输出的状态行、日志的前缀、`--debug` 的步骤、`runCommand` 的第二个参数、报错都用它                                         |
| 写错名字 | 报 `UNKNOWN_SUBCOMMAND`，带最相近的名字，列出所有子命令                                                                                                                                 |
| `--help` | `pnpm ruleo --help` 把子命令缩进列在命令下面；`pnpm ruleo release --help` 列出子命令、不写时执行什么，别的插件加的标出来源；`pnpm ruleo release publish --help` 只有它的说明和它能用的参数 |

**往别的命令里加的子命令读共用的参数**：它拿到的 `context.args` 是那个命令的参数（`check` 的是 `--changed`）。命令在别的插件里时不能引用它的声明，把用到的那几个按原样写成类型：

```ts
// 往 check 里加的子命令：--changed 时只看这次改动影响到的包
interface CheckArguments {
  options: { changed: { type: 'boolean'; description: string } }
}

export const run = defineRun<CheckArguments>(async ({ args, workspace }) => {
  const all = await workspace.packages()
  const scope = args.changed === true ? (await workspace.affected()).packages : all
  // …只检查 scope 里的包
  return { ok: true, data: scope.map((item) => item.name) }
})
```

**`workspace.affected()`** 返回 `{ base, files, packages, all }`，规则写在 `src/core/services/affected.ts` 开头：

| 问题                      | 结论                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| 相对什么算改动            | 当前分支从主分支分叉的地方：分支上的提交、未提交的改动（暂存和未暂存）、未跟踪的文件都算             |
| 主分支怎么找              | `origin/HEAD`（远端的默认分支），其次本地和远端的 `main`、`master`；都没有时报 `AFFECTED_NO_BASE`    |
| 哪些包算受影响            | 改动的文件所在的包，加上依赖它们的包（一层一层往外）                                                 |
| 不属于任何子包的文件改了  | 所有包都算受影响（`all: true`），只有 `*.md` 例外：宁可多查，不漏查；有 turbo 时没变的包直接命中缓存 |
| 不在 git 仓库里、没有提交 | 报 `AFFECTED_NOT_GIT`                                                                                |

实测 `turbo run --affected` 的「改动」是同一个范围，但根目录文件只有 `turbo.json` 算全部（改 `.oxlintrc.json`、lockfile 只算根目录自己），所以没有直接用它；没有 turbo 的项目也要能算。

**插件作者能依赖的行为**（改动时同步这里和以后的「写一个插件」）：

- 从加载 `ruleo.config.ts` 到执行完，`console` 里写到 stdout 的方法（`log`、`info`、`debug`、`dir`、`table` 等）都改写到 stderr，stdout 上只有内核输出的结果。管不到的：直接写 `process.stdout`、让子进程继承 stdout
- 结果输出完进程就退出，不等插件留下的定时器和连接；要收尾的事放在 `run` 返回之前
- 收到 Ctrl+C / SIGTERM 时触发 `context.signal`，最多等 1 秒，然后以 130 / 143 退出，不输出结果；等待期间再收到一次就立刻退出
- `foreground` 起的子进程运行期间不是这样：Ctrl+C 交给子进程自己处理（终端把 SIGINT 发给整个前台进程组），只发给 ruleo 的 SIGTERM 转给子进程，ruleo 等它退出；要按子进程的退出码退出就返回 `{ ok, exitCode }`
- 内核服务（`workspace`）报的错带着自己的 `code` 和改法，经 `run` 原样往外传，不算插件出错；不用接住再包一层
- `run` 返回的 Promise 一直不结束而进程没有事情可做时，报 `PLUGIN_UNFINISHED`，退出码 2

## 阶段 0：准备 {#phase-0}

**已完成。** 参数解析和配置加载的结论在 [待定事项](#open)。

| 任务                                                                                                                 | 完成标准                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `turbo-discover` 的人工判断支持写原因（`{ "category": "side-effect", "reason": "…" }`）                              | 有用例，旧写法照样能用                                                        |
| 修正 `turbo-discover` 输出的两处措辞：有建议时第一行仍写「没有发现问题」；写了 `--outDir` 时依据仍写「按默认值推断」 | 有用例                                                                        |
| 选参数解析方式：`node:util` 的 `parseArgs`（`turbo-discover`、`create` 在用）还是引入库                              | 要能按命令的 `args` 声明生成 `--help`、支持子命令；结论写进 [待定事项](#open) |
| 选配置加载方式：Node 原生类型擦除还是 jiti                                                                           | 两者耗时差不多（见决策的「启动开销」），按兼容性和报错信息选                  |
| `risky-paths` 加上 `**/ruleo.config.*`                                                                                | `configs/lefthook-config` 里有「拦下」和「放行」的端到端用例                  |

前两项是 [CLI 与 skill](/design/decisions/cli-skills#开工前要先做的事) 里列的，agent 会直接读这些输出，迁入之前先改好。

## 阶段 1：内核 + 迁入 turbo-discover {#phase-1}

**已完成。** 和下面的计划不一样的地方：

- 命令是 `pnpm ruleo turbo-discover`；根目录保留了 `turbo:check`、`turbo:discover` 两个脚本作别名（`verify` 的任务列表里用的是 `turbo:check`）
- `--json` 的输出换成了内核统一的形状：原来整份是发现结果，现在发现结果在 `items[0].data` 里
- 原来对外导出的 `discover`、`formatReport` 不再是公开 API：`@ruleo/cli` 只导出插件 API
- 测试没有放进 `src/plugins/turbo-discover/`，在 `test/turbo-discover/`
- `--patch` 没有用 jsonc-parser 的 `modify`：它自带的格式化会把改动处前后的行一起重排（写在一行里的数组被展开）。现在只用它找位置，文字自己拼

**做什么**：

1. 按 [新增一个共享包](./new-package) 建 `packages/cli`：`bin` 是 `ruleo`，`exports` 指向 `src/index.ts`，`publishConfig` 指向 `dist/`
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
- 内置的子命令一个一个跑，不同时起：每个都会用满 CPU，叠在一起会让测试超时。所以排在后面的，`durationMs` 里包含等前面的时间
- `--changed` 的规则见 [插件 API](#plugin-api) 里的 `workspace.affected()`。Knip 看的是整个仓库，只要有包受影响就整个跑；`check turbo` 只在改动碰了 JSON 文件时才跑（tsconfig 的 `extends` 能指向任何名字的 JSON）

**做什么**：

1. 把 verify 的各项拆成子命令，由内置插件 `check` 声明：`check typecheck`、`check lint`、`check depcheck`、`check knip`、`check test`、`check turbo`
2. 子命令自己调用项目里的脚本和工具（上下文里没有运行工具的服务，见 [插件 API](#plugin-api)）；几条子命令都要用的调用方式写成 `src/plugins/check/` 里的工具函数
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
- 「用了哪些层」指架构分层：预设的每一层标出目录在项目里建了没有。create 模板的层当时给不了，`create-ruleo` 生成项目时不记录用了哪个模板和哪些层（2026-12-18 起记在根目录 `package.json` 的 `ruleo.template`，见 [修订](/design/decisions/ruleo-cli#revision-create)）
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

**`ai` 已完成，取代了下面计划的 `sync`**（skill 还没开始）。为什么、和计划不一样的地方见决策的 [修订](/design/decisions/ruleo-cli#revision-ai)：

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
4. 文档：指南「写一个插件」、参考「插件 API」，标明 1.0 之前是实验性的

**完成标准**：

- 外部插件（本地 `.ts` 和 npm 包两种）都有端到端用例
- 故意在插件入口顶层引入重依赖时，守护测试失败

## 测试的写法 {#tests}

和仓库里其他包一样，按 [在仓库里开发：测试的写法](./#testing) 真实运行。大多数用例在进程内跑（可以打断点），只有进程外壳管的事才起进程：

| 层       | 文件                                                                                           | 测什么                                                                                                                                                     | 怎么测                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 纯函数   | `command-line.test.ts`、`registry.test.ts`、`output.test.ts`、`display-width.test.ts`          | 分词和校验、声明检查和重名、三种输出格式、退出码、报错                                                                                                     | 直接调用，表格式用例，按 `code` 断言                                                                                                                                                                |
| 服务     | `workspace.test.ts`、`affected.test.ts`                                                        | 读 `pnpm-workspace.yaml` 的各种写法、找包、文件属于哪个包；改动影响到哪些包                                                                                | 临时目录里摆出真实的目录结构；临时的 git 仓库里真实提交、改文件                                                                                                                                     |
| 边界     | `boundaries.test.ts`                                                                           | 依赖方向的 lint 规则真的会报                                                                                                                               | 用 ESLint 的接口检查一段故意越界的代码，文件不落盘                                                                                                                                                  |
| 进程内   | `cli.test.ts`                                                                                  | 读配置、加载 `.ts` 插件、帮助、执行、上下文、两种子命令、每种报错的第一行和 `code`                                                                         | `runCli(argv, { cwd })`，临时项目里真实 import                                                                                                                                                      |
| 进程     | `process.test.ts`                                                                              | 退出码、大输出接管道、`\| head`、信号、没接住的异常、懒加载、编译缓存                                                                                      | 真实运行 `src/bin.ts`；懒加载用 Node 的加载钩子记下实际加载了哪些文件                                                                                                                               |
| 类型     | `types.test.ts`                                                                                | `args` 和选项的类型推导；声明和 `run` 对不上时编译失败                                                                                                     | `expectTypeOf` 和 `@ts-expect-error`，由 `pnpm typecheck` 检查                                                                                                                                      |
| 构建     | `build.test.ts`                                                                                | 打包后的入口、分块、source map、`UsageError` 跨文件也认得出                                                                                                | tsdown 构建到临时目录后真实运行（没有运行时依赖，不用安装）                                                                                                                                         |
| 插件     | `testing.test.ts`                                                                              | 一条命令或子命令（全名 `命令 子命令`）的 `run`                                                                                                             | `runCommand(plugin, 名字, { args, packages, changedFiles })`，上下文是假的，不起进程                                                                                                                |
| 内置插件 | `test/check/`、`test/turbo-discover/`、`test/info/`、`test/run/`、`test/generate/`、`test/ai/` | 每项检查在各种仓库里的结果、`--changed`、`--patch`、发现程序的判断、项目结构；`run` 的搜索、列表的按键；`ai` 每个工具写到哪、归属和冲突、区域和 MCP 的合并 | `helpers.ts` 的 `workspace` 建临时的 pnpm + turbo 仓库，`runCli` 真实运行 turbo、pnpm、git；`ai` 的用例把 HOME 指到临时目录（`test/ai/helpers.ts` 的 `useHome`），团队仓库和项目都是真实的 git 仓库 |
| 伪终端   | `test/run/process.test.ts`                                                                     | 选择列表、把终端交给子进程、Ctrl+C、stty 前后一致；和 `cd 包目录 && pnpm run` 对照                                                                         | python3 的 `pty` 模块起会话首进程（没有 python3 时跳过）                                                                                                                                            |

- 临时项目在仓库外，引用 `@ruleo/cli` 时直接写本包 `src/index.ts` 的文件地址（`test/helpers.ts` 的 `API`）
- 内核的用例用测试插件自己的命令（`HELLO_PROJECT` 的 `hello:all` 和 `hello:sub`），不用内置的 `check`：内置的子命令增减时内核的用例不用跟着改。例外是 `cli.test.ts` 里两处写了内置命令的清单和数量（`--help --json`、`--debug`），新增内置插件时要改
- `test/info/` 的临时项目要装 `@ruleo/depcruise-config`：`test/info/helpers.ts` 的 `projectWithDepcruise` 把本仓库的那个包链接进临时项目的 `node_modules`，配置文件和 CLI 都从那里找到它
- 要按键、看画面的用例用 `test/terminal.ts` 的假终端，不起进程
- `test/generate/`、`test/create/` 在临时目录里造一个模板仓库（部分用例是 git 仓库，测 `ref`），经 `@ruleo/templates` 真实拉取，不 mock。`@ruleo/templates` 运行 git 时读 `process.env`，和环境变量有关的用例用 `vi.stubEnv`
- 新增一种报错：在 `core/errors.ts` 的 `ERROR_KINDS` 加 `code`，在 `cli.test.ts` 的报错表里加一行（文字和 `--json` 两种输出都会检查）
- `test/updates/` 模拟发版：`release.ts` 在本机起一个假的 registry，把真实的构建产物「发布」成想要的版本，家目录和 pnpm 的全局目录都在临时目录里。要自己试一遍，运行 `pnpm --filter @ruleo/cli simulate-update`，它用同一套东西打开一个装着旧版本的 shell
- 改了 `bin.ts`：在 `process.test.ts` 加用例；这里的行为进程内测不到
- 阶段 5 还要加：打包后装进临时项目、同时装一个 npm 形式的外部插件（`package.test.ts`，照 `vite-config` 的写法）；skill 和 CLI 一致的检查

## 文档要同步的 {#docs}

随阶段推进更新，不要等到最后：

| 什么时候  | 改什么                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 阶段 1    | 上面的迁移清单；`CLAUDE.md` 的目录结构和常用命令（`pnpm turbo:discover` → `pnpm ruleo turbo-discover`）                          |
| 阶段 1    | 决策 [ruleo CLI](/design/decisions/ruleo-cli) 改为「试验中」，补上具体文件；[turbo 配置](/design/decisions/turbo-discover) 改包名 |
| 阶段 2、3 | 新建指南 `docs/guide/repo/`（概览、日常使用）、参考 `docs/reference/repo/`（每个命令的参数和输出）                              |
| 阶段 4    | 决策 [CLI 与 skill](/design/decisions/cli-skills) 改为「已采纳」；模板仓库的 `AGENTS.md`                                        |
| 阶段 5    | 指南「写一个插件」、参考「插件 API」；本页改写成「维护 ruleo CLI」                                                               |

## 之后的命令 {#later}

第一版完成后按需要加，每个都是一个内置插件。已经加了的：`run`（列出、搜索、运行各包的脚本，见决策的 [修订](/design/decisions/ruleo-cli#revision-run)）、`generate`（按模板仓库里的生成器新建代码，见 [修订](/design/decisions/ruleo-cli#revision-generate)）、`self-update` 和 `changelog`（更新 ruleo 自己，见 [修订](/design/decisions/ruleo-cli#revision-update)）。还没加的：

| 命令       | 做什么                                           | 什么时候值得做                       |
| ---------- | ------------------------------------------------ | ------------------------------------ |
| `doctor`   | 环境、hooks、生成文件是否过期，插件加载耗时      | 有人第二次问「为什么我这里跑不起来」 |
| `add <层>` | 给已有项目补模板的一层                           | 模板的层稳定以后                     |
| `gen api`  | 由 OpenAPI 生成 DTO 类型和 MSW handlers          | 有后端提供 OpenAPI 的项目要用        |
| `upgrade`  | 已生成的项目跟上新约定                           | 生成的项目多起来、约定第一次大改     |
| `release`  | 记录变更 → 算版本号 → changelog → `pnpm publish` | `@ruleo/*` 准备第一次发布前           |

## 待定事项 {#open}

实施过程中要拍板的，定了以后写进决策或本页：

- ~~参数解析用 `parseArgs` 还是引入库（阶段 0）~~：用 `node:util` 的 `parseArgs`，但只用来分词（非 strict、要 tokens），校验自己做。原先选 citty 是为了它的 lazy command，但它列帮助时会 import 每个子命令拿说明，`--help` 等于全部加载；懒加载改由插件 API 自己做（声明随插件入口加载，`run: () => import(…)` 到执行时才加载），和用哪个解析库无关。先试过 strict 模式加「把英文报错换成中文」，后来位置参数、数字、可选值、相近名字提示、稳定的 `code` 都要自己查，而且依赖 Node 报错的文字，改成了现在的做法（见决策的 [修订](/design/decisions/ruleo-cli#revision-kernel)）。插件 API 不暴露解析库的类型，以后换库不影响插件
- ~~配置用原生类型擦除还是 jiti 加载（阶段 0）~~：用 Node 原生类型擦除，与仓库里其他 TS 配置的约定一致（相对导入带 `.ts`、只能用可擦除语法）
- ~~CLI 自己是否开启 Node 的编译缓存~~：开，`bin.ts` 在加载内核之前调用 `enableCompileCache()`。发布的产物带 TS 配置和插件时 `--help` 从 40 ms 降到 26 ms。仓库里直接跑 `src/bin.ts` 约 47 ms：入口本身是 TS，加载类型擦除器的十几毫秒发生在打开缓存之前，省不掉
- ~~`--changed` 怎么算受影响的包（阶段 2）~~：相对主分支的分叉点；不属于任何子包的文件改了算全部，`*.md` 除外。规则和实测 turbo 的对照见 [插件 API](#plugin-api)
- ~~命令怎么调用~~：`pnpm repo` 会被 pnpm 转给 `npm repo`，命令名改成 `ruleo`（见 [总览](#overview)）。以后正式定名时，名字不能和 pnpm 的命令重名
- 在 Node 22 上跑一遍测试：`fs.globSync` 的 `exclude` 数组、`module.registerHooks` 都在 `engines` 的范围内，但目前只在 Node 24.22 上跑过
- `check` 的 `Issue` 第二步（解析成文件、行号、规则名、改法）还没做，先做哪几个工具也没定。现在调的是各包的脚本，拿不到工具的 JSON 输出；要做就得绕开脚本直接调工具，怎么保证和 `pnpm verify` 一致要先想清楚
- 规则数据从测试目录挪出来的方式：挪源码还是构建时生成（阶段 3）
- `info` 要不要给 create 模板的层：现在给不了，生成的项目里没有记录。做 `add <层>` 时一起定
- `info` 的分层表和文档站预设页的分层表（`docs/reference/depcheck/vue.md`、`react.md`）现在是两份：前者来自预设里的数据，后者手写。要不要让文档页也读 `describeConfig`，和 `explain` 的规则数据一起考虑
- 要不要支持声明式命令：在 `ruleo.config.ts` 里写「命令名、描述、参数 → 脚本」，不用写插件代码（参考 Rush 的 `command-line.json`）。好处是多数团队命令用不着插件 API；代价是又多一种写法
