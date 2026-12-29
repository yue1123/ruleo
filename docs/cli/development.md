# 开发 ruleo

写给要改 `packages/cli` 本身的人：改内核、加一个内置命令、修内置插件。只是给自己团队加命令和检查的话，不用改这个包，见 [写一个插件](./plugins)。

## 跑起来 {#run}

环境和仓库里其他包一样，见 [在仓库里开发：环境准备](/contributing/#setup)。装好依赖以后，仓库里的 `pnpm ruleo` 跑的就是 `packages/cli/src/bin.ts` 的源码：Node 原生的类型擦除直接运行，不用构建，改了代码下一次运行就生效。

```sh
pnpm ruleo --help                                   # 仓库根目录或任何子目录
node <ruleo 的路径>/packages/cli/src/bin.ts info    # 在别的项目里试：和全局安装的 ruleo 一样
```

日常用到的命令，都在仓库根目录执行：

```sh
pnpm --filter @ruleo/cli test                       # 全部测试
pnpm --filter @ruleo/cli test test/cli.test.ts      # 只跑一个文件
pnpm --filter @ruleo/cli typecheck                  # 类型检查，test/types.test.ts 靠它
pnpm --filter @ruleo/cli lint                       # 依赖方向的规则也在这里
pnpm --filter @ruleo/cli build                      # tsdown 构建到 dist/，只有发布和 build.test.ts 用
pnpm --filter @ruleo/cli simulate-update            # 手动试更新流程：打开一个装着旧版本的 shell
pnpm verify                                        # 改完必跑
```

想知道一条命令走到了哪一步、每步花了多久，加 `--debug`（或设 `RULEO_DEBUG=1`），报错会带堆栈：

```
$ pnpm ruleo info project --debug
[ruleo] 用正在运行的 ruleo 0.0.0（/…/ruleo/packages/cli）：项目里装的就是这一份
[ruleo     0.2ms] 进到内核，进程已经运行 43.7ms；cwd /…/ruleo
[ruleo     1.3ms] 配置 /…/ruleo/ruleo.config.ts
[ruleo     1.9ms] 注册了 8 个插件、9 条命令
[ruleo     2.5ms] 命令 info project，仓库根目录 /…/ruleo
[ruleo     7.0ms] 加载 info project 的模块（4.2ms）
[ruleo    12.2ms] 执行 info project（5.2ms）
✓ info project（info）
```

用例大多在进程内跑（`runCli`），在编辑器里给 `packages/cli/src/` 打断点、用 Vitest 扩展调试单个用例就行，不用附加到子进程。

## 包结构 {#structure}

```
packages/cli/
├── src/
│   ├── bin.ts              # 入口：决定这次由哪一份 ruleo 执行，交给项目里的那一份或加载进程外壳
│   ├── launch.ts           # bin.ts 用的判断：项目里装没装、是不是同一份、哪些命令不交；只用 node: 模块
│   ├── shell.ts            # 进程外壳：除了 bin.ts 只有这里碰 process（编译缓存、写完再退出、信号、没接住的异常、留下的子进程）
│   ├── main.ts             # 内核入口 run(argv, io)：按顺序串起各阶段，返回退出码
│   ├── index.ts            # 公开入口：只转发 api/
│   ├── testing.ts          # 测试入口 @ruleo/cli/testing：runCli、runCommand，不起进程
│   ├── api/                # 插件 API：插件和内核之间的契约，不依赖其他模块
│   │   ├── arguments.ts    # 参数的声明，以及从声明推出的 args 类型
│   │   ├── context.ts      # run 拿到的上下文
│   │   ├── command.ts      # Result、Issue、run 模块的形状
│   │   ├── plugin.ts       # 插件和配置的形状，definePlugin 检查声明用的类型
│   │   ├── errors.ts       # UsageError
│   │   ├── clipboard.ts    # 复制到剪贴板（pbcopy、clip、wl-copy、xclip、OSC 52），bug 和 upgrade-template 用
│   │   ├── guards.ts、compare.ts、suggest.ts、display-width.ts、secrets.ts  # 内核和插件都要用的小工具，见「插件 API」
│   │   └── define.ts       # defineConfig、definePlugin、defineArguments、defineRun
│   ├── core/               # 内核：按执行顺序 config → registry → command-line → run → output
│   │   ├── errors.ts       # CliError，所有报错的 code、归类和默认链到的文档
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
│   │   │   ├── install.ts      # 全局安装的是哪个包管理器装的：按安装路径认，各家怎么查最新版本、怎么更新
│   │   │   ├── latest.ts       # 查最新版本：运行 install.ts 给出的命令
│   │   │   ├── changelog.ts    # 读随包发布的 CHANGELOG.md
│   │   │   ├── package.ts      # 包自己的 package.json：版本，文档站和仓库的地址
│   │   │   ├── state.ts        # ~/.ruleo/update/：前台和后台各写一个文件
│   │   │   ├── template-notice.ts  # 项目模板有更新的提示，节奏和 notice.ts 一样
│   │   │   ├── template-state.ts   # 模板的检查记下的东西，按「仓库、ref、项目现在的提交」记
│   │   │   └── template.ts     # 查模板仓库最新的提交（@ruleo/templates 的 checkSource），用到时才加载
│   │   └── services/       # 经上下文交给插件的服务
│   │       ├── workspace.ts    # 仓库里的包
│   │       ├── script-info.ts  # 常见脚本名的内置说明
│   │       ├── affected.ts     # 这次改动影响到哪些包（check --changed 用）
│   │       ├── bugs.ts         # 上下文的 bugs：建的时候什么都不读，用到时才加载下面这个
│   │       └── bug-records.ts  # ~/.ruleo/bugs/：记下 ruleo 自己的报错（脱敏、只留 10 条），ruleo bug 读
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
│       ├── templates/      # 命令 templates init：新建一个模板仓库
│       │   ├── index.ts、init.ts、errors.ts  # 声明、执行、报错
│       │   └── starter/        # 写出去的内容：清单和共用的层在 index.ts，其余是 vue.ts、react.ts、generators.ts、readme.ts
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
│       ├── deps/           # 命令 deps：读项目在 project.ts，查版本交给 pnpm（pnpm.ts），能升什么在 updates.ts（跨了大版本的，现在的大版本里最新的由 within-major.ts 查），合不合得来在 compatibility.ts、conflicts.ts，改文件在 files.ts、workspace-file.ts
│       ├── self-update/    # 命令 self-update 和 changelog；提示不在这里，由内核给
│       ├── bug/            # 命令 bug（别名 issue）：把记下的报错整理成 issue
│       │   ├── index.ts        # 声明；选项 copy / open 换掉剪贴板和浏览器（测试用）
│       │   ├── run.ts          # 选一次报错 → 整理 → 终端前的人复制、开浏览器，其余只输出
│       │   ├── issue.ts        # 标题和 Markdown 正文、GitHub / GitLab 预填的新建 issue 地址
│       │   └── system.ts       # 打开浏览器
│       └── explain/        # 还没有
└── test/                   # 内核的用例在这一层，内置插件的在 test/<插件>/ 下
```

一条数据流，每一步都能单独调用：

```
argv → split（全局参数 + 命令名）→ 按声明校验 → Invocation → execute → Outcome[] → render → { stdout, stderr, 退出码 }
```

- **只有 `bin.ts` 和进程外壳 `shell.ts` 碰 process**。内核拿到的是 `Io`（cwd、环境变量、怎么写 stdout / stderr、中断信号、终端、把终端交给子进程的 `foreground`），返回退出码；测试里把 `Io` 接到内存里的字符串上，`foreground` 改成用管道起子进程，不用起 ruleo 的进程。有 lint 守着：`bin.ts`、`shell.ts` 和测试入口 `testing.ts` 以外用到 `process` 就报，只有 `process.platform`、`process.version(s)` 可以读（它们不随这次运行变）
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
- 新增内核模块时在 `CORE_DEPENDENCIES` 里加一行（没登记的模块引用谁都不受限，`test/restrictions.test.ts` 会报漏掉的）

同一个文件里还有几条对整个 `src/` 都适用的限制（`cli/` 开头的规则），报错写了改法，`test/restrictions.test.ts` 故意违反来确认它们会报：

- 不碰 `process`（见上）
- 不同步起子进程（`spawnSync`、`execFileSync`、`execSync`）：事件循环卡住，运行中的状态画不出来，Ctrl+C 也收不到
- `styleText` 要带 `{ validateStream: false }`：要不要上色内核已经判断过了，不带的话 Node 会再去看 `process.stdout`
- `bin.ts` 不静态 import 本包的模块（只有 `launch.ts` 例外，原因见下一节）。`test/process.test.ts` 另外数一遍默认缓存目录里的文件，顺序反了会报

### 入口和进程外壳 {#bin}

`bin.ts` 先用 `launch.ts` 决定这次由哪一份 ruleo 执行，再分两路：

- **交给项目里的那一份**：从当前目录往上找 `node_modules/@ruleo/cli`（按目录和真实路径找，`exports` 里没有 `./package.json`），和正在运行的不是同一个包目录时，在同一个进程里 `import` 它 `package.json` 里 `bin.ruleo` 指向的文件，`bin.ts` 后面的都不再执行。被交过去的那一份有自己的进程外壳，所以 `bin.ts` 在这之前什么都不注册（信号、警告的处理、编译缓存）。`self-update`、`changelog`（含别名 `up`）不交，名字写死在 `launch.ts` 的 `OWN_INSTALL_COMMANDS`：这时内核还没加载，认不了注册表，`test/launch.test.ts` 确认它和 self-update 插件的声明对得上。项目里的那份没有这条内置命令时也不交：两边都读 `package.json` 的 `ruleoCommands`（内置命令的名字和别名，同一个测试对照 `BUILTIN_PLUGINS`）
- **不交**：动态加载 `shell.ts`，调用 `start(入口)`。入口的路径交给内核当 `self.script`，不能用 `shell.ts` 自己的路径：构建以后它是带哈希的分块，写进别的工具的命令（hook、补全）要指向 `bin.mjs`

`bin.ts` 里不能静态引用内核和进程外壳：编译缓存要在加载内核之前打开，静态 import 会先于它执行；交出去的时候进程外壳一样都不能注册。`launch.ts` 只用 `node:` 的模块、同步读几个 `package.json`，不读 `process`，要用的由 `bin.ts` 传进去。

交过去时在 `globalThis[Symbol.for('ruleo.delegatedFrom')]` 记下交出去的那一份的包目录（`launch.ts` 的 `DELEGATED_FROM`），被交过去的那一份看到它就不再往下交。交是同一个进程里的 `import`，记在进程里就够了；不用环境变量，免得插件起的子进程跟着不交。

进程外壳在执行命令之前记下 `process.getActiveResourcesInfo()`，退出前再取一次，多出来的 `ProcessWrap` 就是插件起了没等的子进程，交给内核的 `reportLeftovers` 提醒；其余的（定时器、连接）只在 `--debug` 时列出。unref 过的（后台检查新版本的进程）不在列表里，`foreground` 起的已经等它结束了，都不会被算进去。

## 加一个内置命令 {#new-command}

内置命令也是插件，用的是和外部插件 [同一套 API](./plugin-api)，区别只是放在包里、默认注册。照着做：

1. **建目录** `src/plugins/<名字>/`：`index.ts` 只放声明（`definePlugin`、`defineArguments` 从 `../../index.ts` 引入），每条命令或子命令的 `run` 放在旁边的同名文件里
2. **注册**：在 `src/plugins/index.ts` 的 `BUILTIN_PLUGINS` 里加一项。顺序就是帮助里命令的顺序。命令名和别名按字母顺序加进本包 `package.json` 的 `ruleoCommands`：全局的 ruleo 靠它知道项目里的版本有没有这条命令（`test/launch.test.ts` 守着）
3. **报错**：使用者能修的抛 `UsageError`，带上插件自己的 `code`（`名字_*`），第一行写改法
4. **测试**放在 `test/<名字>/`，用 `runCli` 在临时项目里真实运行；`test/cli.test.ts` 里有两处写了内置命令的清单和数量（`--help --json`、`--debug`），要跟着改
5. **文档**：[命令一览](./#commands)、[使用](./usage)、[命令参考](./reference)（参数、`--json` 的字段、报错表里的 code）、包里的 README

几条容易踩的：

| 情况                          | 怎么做                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 要用另一个内置插件的功能      | 不能 import 它（lint 会报）。由那个插件往命令里加子命令（`check turbo` 是 turbo-discover 插件加的），或者把共用的部分做成内核服务、经上下文提供 |
| 命令在项目外也要能用          | 声明 `standalone: true`（`create`、`self-update`、`changelog`）：`ruleo.config.ts` 读不了时只警告、照常执行                                     |
| 几个动作各有参数              | 写成带子命令的命令，每条子命令自己的 `args`（`ai`、`generate`），不要用位置参数凑                                                               |
| 汇总各插件内容                | 写成 `multiple: true` 的命令（`check`、`info`），别的插件才能往里加                                                                             |
| 把参数原样转给别的工具        | 声明 `passthrough: true`（`i18n`），用项目里装的那个工具，见 [插件 API](./plugin-api#passthrough)                                               |
| 用到重的依赖                  | 运行时要用的库放 `dependencies`，只在用到的 `run` 里动态 import；入口顶层不引（`test/process.test.ts` 的加载测试守着 `--help`）                 |
| 要调用 ESLint、turbo 这类工具 | 不放进 `dependencies`，用项目里装的                                                                                                             |
| 要联网、起子进程              | 用上下文的 `progress` 包上；把终端交给子进程用 `foreground`，不要自己 `spawn` 再 `stdio: 'inherit'`（lint 会报）                                |

## 改内核 {#core}

| 改什么                                                 | 一起改什么                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| 新增内核模块（`src/core/` 下）                         | 本包 `eslint.config.ts` 的 `CORE_DEPENDENCIES` 加一行，写明它能引用谁                                                          |
| 新增一种报错                                           | `src/core/errors.ts` 的 `ERROR_KINDS` 登记 `code`；`test/cli.test.ts` 的报错表加一行；[报错表](./reference#errors)             |
| 改 `src/bin.ts`、`launch.ts`、`shell.ts`               | `test/process.test.ts` 加用例：退出码、信号、管道、懒加载、编译缓存、交给项目里的 ruleo，进程内测不到                          |
| 改插件 API（`src/api/`）、测试入口（`src/testing.ts`） | `test/types.test.ts`；同步 [插件 API](./plugin-api) 和教程 [写一个插件](./plugins)。往 `src/index.ts` 加导出要慎重：对外是 API |
| 改文字输出、运行中的状态                               | `test/output.test.ts`、`test/display.test.ts`；[使用](./usage) 里的例子重新跑一次                                              |
| 改参数解析                                             | 只在 `src/core/command-line/` 里改；不要依赖 Node 报错的文字                                                                   |
| 改补全的候选（`src/core/command-line/complete.ts`）    | `test/completion/complete.test.ts`；它和解析共用分词，声明里加了新字段（如 `choices` 这类限定取值的）时补全也要认得            |

还有几条没有检查守着，要自己记住：

- 报错用 `cliError(code, message)`，第一行是一句完整的改法
- 不为某一条命令在内核里加分支：两种带子命令的声明走同一套注册、解析、执行，新需求先看能不能写成声明（[为什么](/design/decisions/ruleo-cli#revision-multiple)）
- 上下文只放内核本来就知道、或几条子命令要共用一份的东西，不提供运行工具和 git 的服务；往上下文加字段和往 `src/index.ts` 加导出一样，对外是 API
- `mode.color` 是 `false` 时 `text` 里不能有颜色码：只有 `info` 有用例，别的命令要自己守
- 状态的符号和颜色只写在 `src/core/status.ts`，别处用 `statusMark`
- `self-update` 运行 `pnpm add --global` 以后不能再动态 import：旧版本的文件可能已经删了；也不加参数绕过使用者设的 `minimumReleaseAge`
- `progress` 的任务里不能提问：画面会叠在一起，提问放在两次 `progress` 之间
- 帮助、报错和提示里的命令用 `ruleoCommand()` 拼，不写死：只有全局安装时它是 `ruleo`。它只能在执行时调用，插件声明里的说明文字不写命令前缀。文档里一律写 `pnpm ruleo <命令>`，简称 `ru` 只在安装页提一次
- 按名字匹配声明的地方（如 `main.ts` 的 `standaloneCommand`）也要认别名：经 `registry/create.ts` 的 `lookupCommand` / `lookupSubcommand` 找

## 改内置插件 {#builtin-plugins}

`ai`、`generate`、`completion` 的目录下各有一份 `CLAUDE.md`，只写检查不了的告诫（会在使用者机器上执行什么、会改使用者的哪些文件），改之前先读。流程上要一起改的：

| 改什么                                              | 一起改什么                                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check` 里根目录算不算一个包                        | 和 `configs/lefthook-config/src/scripts/typecheck.sh` 是同一条规则，各写了一份：改一边要改另一边                                                                                          |
| `turbo-discover` 读任务配置                         | 生效的配置只从 turbo 拿（`turbo query`、`--dry=json`），不自己合并 `extends` 和包级 turbo.json                                                                                            |
| `turbo-discover` 认新工具                           | `tools.ts` 的 `TOOLS` 加一条；`test/turbo-discover/tools.test.ts` 加用例                                                                                                                  |
| `run` 的搜索打分                                    | 先跑 `test/run/search.test.ts`：里面是写打分函数之前定的期望，和写完以后才补的留出组                                                                                                      |
| `deps` 的冲突判断（`conflicts.ts`）                 | 先在 `test/deps/conflicts.test.ts` 加用例。写文件不用 `pnpm update`（它会清掉 `pnpm-workspace.yaml` 的注释），改动都在原文上做                                                            |
| `deps` 调 pnpm 的参数                               | 端到端用例用的是假的 pnpm（`test/deps/helpers.ts`），不联网：改了参数要在临时 monorepo 里用真的跑一次                                                                                     |
| `deps` 的 `--json` 字段                             | `types.ts`；[命令参考](./reference#deps)                                                                                                                                                  |
| `i18n`、新增转发别的工具的命令                      | 只转发（声明里写 `passthrough: true`），不自己实现那个工具的检查，也不把它放进 `dependencies`：版本由模板固定                                                                             |
| `templates init` 写出的内容（`starter/`）、清单格式 | 测试只看生成的文件，不装依赖：改完手动建一个仓库，Vue、React 各创建一个项目，跑一遍生成器、`pnpm test` 和 `pnpm build`，打开生成的页面。骨架的 `README.md` 也写了清单和变量的用法，一起改 |
| `generate` 的清单格式、变量、报错 code              | [generators.json](./reference#generators-json)；`test/generate/errors.test.ts` 的报错表                                                                                                   |
| `generate` 多了一种会让写入中途失败的情况           | 在 `disk.ts` 的 `planFile` 里提前算成冲突；`test/generate/generate.test.ts` 加「一个文件都不写」的用例                                                                                    |
| `ai` 新增工具                                       | `tools.ts` 的 `TOOLS` 加一条；`test/ai/ai.test.ts` 的 `WRITTEN` 和 `test/ai/hooks.test.ts` 的期望表按 `ToolId` 列全，少一项类型检查会报；[写到哪里](./reference#ai-targets)               |
| `ai` 的归属规则、hook 的合并                        | 先改 `test/ai/` 的用例。Claude Code、Codex 的 hook 写在主检出里、几个 worktree 共用，合并时要看别的范围的账本                                                                             |
| `ai` 认哪些内容会自动执行（`executions.ts`）        | 先查各工具的官方文档，依据和核对日期记在文件开头；`test/ai/executions.test.ts` 里「会」「不会」两边都加用例                                                                               |
| `ai` 的自动同步入口（`launcher.ts`）                | 脚本是 POSIX sh：`test/ai/auto-sync.test.ts` 用 dash 再跑一遍「hook 触发」，机器上没有 dash 时这一组跳过，装上再跑。写进工具的那句命令不改，有用例逐字比较                                |
| `ai` 的规则怎么渲染（`renderRule`）                 | `restore.ts` 是它反过来的那一半，一起改；`test/ai/restore.test.ts` 每种格式渲染再还原                                                                                                     |
| `ai` 的 `--json` 字段                               | `types.ts`；[命令参考](./reference#ai)                                                                                                                                                    |
| `completion` 的补全脚本（`scripts.ts`）             | `test/completion/install.test.ts` 在真的 bash、zsh、fish 里跑（机器上没有的跳过）。`~/.ruleorc` 两个 shell 共用，两边都要能解析；要兼容 macOS 自带的 bash 3.2 和 BSD 的工具               |
| 测试里要写密钥、带密码的地址                        | 拼接着写（`['ghp', '…'].join('_')`）：整个写出来过不了提交前的密钥检查                                                                                                                    |

内置插件里另有三条 lint 规则，写在本包 `eslint.config.ts`（`cli/` 开头），报错里有改法，`test/boundaries.test.ts` 确认它们真的会报：

- `cli/no-stdio-inherit`：插件里不自己 `spawn` 再 `stdio: 'inherit'`，用上下文的 `foreground`
- `cli/ai-no-child-process`：`ai` 插件里只有 `git.ts` 能起子进程，运行 git 都经过它的 `git` / `gitBytes`
- `cli/ai-no-write-file`：`ai` 插件里各工具的配置和账本用 `files.ts` 的 `writeFileSafely` 写；临时文件、占锁这类要直接写的，在 `eslint-disable` 里写原因

## 测试的写法 {#tests}

和仓库里其他包一样，按 [在仓库里开发：测试的写法](/contributing/#testing) 真实运行。大多数用例在进程内跑（可以打断点），只有进程外壳管的事才起进程：

| 层       | 文件                                                                                                                            | 测什么                                                                                                                                                                                                                    | 怎么测                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 纯函数   | `command-line.test.ts`、`registry.test.ts`、`output.test.ts`、`display-width.test.ts`                                           | 分词和校验、声明检查和重名、三种输出格式、退出码、报错                                                                                                                                                                    | 直接调用，表格式用例，按 `code` 断言                                                                                                                                                                |
| 服务     | `workspace.test.ts`、`affected.test.ts`                                                                                         | 读 `pnpm-workspace.yaml` 的各种写法、找包、文件属于哪个包；改动影响到哪些包                                                                                                                                               | 临时目录里摆出真实的目录结构；临时的 git 仓库里真实提交、改文件                                                                                                                                     |
| 边界     | `boundaries.test.ts`、`restrictions.test.ts`                                                                                    | 依赖方向和本包自己的 lint 规则真的会报；内核模块都登记过                                                                                                                                                                  | 用 ESLint 的接口检查一段故意越界的代码，文件不落盘                                                                                                                                                  |
| 进程内   | `cli.test.ts`                                                                                                                   | 读配置、加载 `.ts` 插件、帮助、执行、上下文、两种子命令、每种报错的第一行和 `code`                                                                                                                                        | `runCli(argv, { cwd })`，临时项目里真实 import                                                                                                                                                      |
| 进程     | `process.test.ts`                                                                                                               | 退出码、大输出接管道、`\| head`、信号、没接住的异常、懒加载、编译缓存、交给项目里的 ruleo、留下的子进程                                                                                                                   | 真实运行 `src/bin.ts`；懒加载用 Node 的加载钩子记下实际加载了哪些文件；项目里的 ruleo 是临时项目 `node_modules` 里的假包，或复制一份 `src/`                                                         |
| 类型     | `types.test.ts`                                                                                                                 | `args` 和选项的类型推导；声明和 `run` 对不上时编译失败                                                                                                                                                                    | `expectTypeOf` 和 `@ts-expect-error`，由 `pnpm typecheck` 检查                                                                                                                                      |
| 构建     | `build.test.ts`                                                                                                                 | 打包后的入口、分块、source map、`UsageError` 跨文件也认得出                                                                                                                                                               | tsdown 构建到临时目录后真实运行（没有运行时依赖，不用安装）                                                                                                                                         |
| 插件     | `testing.test.ts`                                                                                                               | 一条命令或子命令（全名 `命令 子命令`）的 `run`                                                                                                                                                                            | `runCommand(plugin, 名字, { args, packages, changedFiles })`，上下文是假的，不起进程                                                                                                                |
| 内置插件 | `test/check/`、`test/turbo-discover/`、`test/info/`、`test/run/`、`test/generate/`、`test/ai/`、`test/completion/`、`test/bug/` | 每项检查在各种仓库里的结果、`--changed`、`--patch`、发现程序的判断、项目结构；`run` 的搜索、列表的按键；`ai` 每个工具写到哪、归属和冲突、区域和 MCP 的合并；`bug` 的 issue 内容和地址（剪贴板、浏览器用插件选项换成假的） | `helpers.ts` 的 `workspace` 建临时的 pnpm + turbo 仓库，`runCli` 真实运行 turbo、pnpm、git；`ai` 的用例把 HOME 指到临时目录（`test/ai/helpers.ts` 的 `useHome`），团队仓库和项目都是真实的 git 仓库 |
| 伪终端   | `test/run/process.test.ts`                                                                                                      | 选择列表、把终端交给子进程、Ctrl+C、stty 前后一致；和 `cd 包目录 && pnpm run` 对照                                                                                                                                        | python3 的 `pty` 模块起会话首进程（没有 python3 时跳过）                                                                                                                                            |

- 临时项目在仓库外，引用 `@ruleo/cli` 时直接写本包 `src/index.ts` 的文件地址（`test/helpers.ts` 的 `API`）
- 内核的用例用测试插件自己的命令（`HELLO_PROJECT` 的 `hello:all` 和 `hello:sub`），不用内置的 `check`：内置的子命令增减时内核的用例不用跟着改。例外是 `cli.test.ts` 里两处写了内置命令的清单和数量（`--help --json`、`--debug`），新增内置插件时要改
- `test/info/` 的临时项目要装 `@ruleo/depcruise-config`：`test/info/helpers.ts` 的 `projectWithDepcruise` 把本仓库的那个包链接进临时项目的 `node_modules`，配置文件和 CLI 都从那里找到它
- 要按键、看画面的用例用 `test/terminal.ts` 的假终端，不起进程；运行中的状态这类靠移动光标画出来的，用同一个文件的 `screenOf` 把写出的内容还原成屏幕再断言
- `test/ai/` 的用例读写家目录：`test/ai/setup.ts`（`vitest.config.ts` 的 `setupFiles`）在每个文件开始前把 `HOME` 指到临时目录，`useHome()` 再给每个用例换一个新的。漏了 `useHome()` 也写不到真的家目录，`test/ai/home.test.ts` 守着
- `test/generate/`、`test/create/` 在临时目录里造一个模板仓库（部分用例是 git 仓库，测 `ref`），经 `@ruleo/templates` 真实拉取，不 mock。`@ruleo/templates` 运行 git 时读 `process.env`，和环境变量有关的用例用 `vi.stubEnv`
- 新增一种报错：在 `core/errors.ts` 的 `ERROR_KINDS` 加 `code`，在 `cli.test.ts` 的报错表里加一行（文字和 `--json` 两种输出都会检查）；进程内走不到的在别的测试文件里按 `code` 断言，再写进表后面的 `TESTED_ELSEWHERE`。哪个 `code` 都没有用例时，同一个文件里的用例会报
- `test/updates/` 模拟发版：`release.ts` 在本机起一个假的 registry，把真实的构建产物「发布」成想要的版本，家目录和 pnpm 的全局目录都在临时目录里。要自己试一遍，运行 `pnpm --filter @ruleo/cli simulate-update`，它用同一套东西打开一个装着旧版本的 shell。`self-update`、`changelog` 两条命令的用例也在这里，和内核的更新提示放在一起（没有 `test/self-update/`）。让 ruleo 认得一个新的包管理器时，除了 `src/core/updates/install.ts` 的 `RULES`，`install.test.ts` 会要它的安装路径
- 改了 `bin.ts`、`launch.ts`、`shell.ts`：在 `process.test.ts` 加用例；这里的行为进程内测不到。要「人在终端前」的用例（提醒只给人看）用 `--import` 把 `isTTY` 装成 true，环境变量用 `test/terminal.ts` 的 `humanEnvironment()`：测试本身可能是 agent 跑的
- 会让 ruleo 出 `INTERNAL`、内置命令 `PLUGIN_*` 的用例会往 `~/.ruleo/bugs/` 记报错：用 `useHome()` 把家目录指到临时目录（`test/bugs.test.ts`），起进程的给 `scratchHome()`
- 还没有的：打包后装进临时项目、同时装一个 npm 形式的外部插件（`package.test.ts`，照 `vite-config` 的写法）。见 [实施方案：阶段 5](./roadmap#phase-5)

## 构建和发布 {#publish}

- 仓库里不构建：`package.json` 的 `bin` 和 `exports` 指向 `src/`。发布时 `prepack` 用 tsdown 构建到 `dist/`，`publishConfig` 把入口换成构建产物
- **必须用 `pnpm publish`**：npm 不认 `publishConfig`，发出去的包会指向 `.ts` 源码
- `test/build.test.ts` 把包构建到临时目录后真实运行，确认产物和源码行为一致
- 版本号和更新日志由发版流程改，不要手动改，见 [发版](/contributing/release)。更新提示和 `self-update` 靠假的 registry 验证：`test/updates/release.ts`；它们读随包发布的 `CHANGELOG.md`，换生成工具时改 `src/core/updates/changelog.ts`

共享包通用的发布约束见 [在仓库里开发：发布](/contributing/#publish)。

### 文档站和仓库的地址 {#links}

报错最后一行的文档链接、`ruleo bug` 打开的新建 issue 页面，地址只写在本包 `package.json` 的标准字段里，运行时从包自己的 `package.json` 读（`src/core/updates/package.ts`，源码和 `dist/` 都是往上找到的第一个）。不用环境变量，也不进 `ruleo.config.ts`：地址是 ruleo 的，不随项目变。

| 字段         | 写什么                                                               | 没写时                                         |
| ------------ | -------------------------------------------------------------------- | ---------------------------------------------- |
| `homepage`   | 文档站的根地址，如 `https://fe.example.com/`；站内路径直接接在它后面 | 内置命令的报错不带链接（不会退回到本机的地址） |
| `bugs.url`   | 仓库的 issues 页面，如 `https://github.com/yue1123/ruleo/issues`     | `ruleo bug` 只输出、复制内容，提示发给维护者   |
| `repository` | 仓库地址（npm 的标准字段，ruleo 自己不读）                           | —                                              |

`bugs.url`、`repository` 已经写好；文档站的地址是 `https://yue1123.github.io/ruleo/`，`homepage` 还没写，等站点上线后补上。发版之前确认一次：链接按 VitePress 的 `cleanUrls` 写成 `<homepage>/cli/reference#run`，改了文档站的 `base` 要把它算进 `homepage`。`bugs.url` 按域名区分 GitHub 和 GitLab（域名里有 `gitlab` 就是 GitLab），自建的托管域名里两个词都没有时，在 `src/plugins/bug/issue.ts` 的 `hostOf` 里加一条。

用例里用 `runCli` 的 `links` 给假的地址，和包里写没写无关。

## 改完以后 {#checklist}

- `pnpm verify` 通过
- 加了命令、改了命令或参数的名字、改了没有终端时的行为：同步仓库根目录的 `skills/ruleo/`（给 agent 的使用手册）。`SKILL.md` 是索引，每个命令怎么用写在 `references/` 里对应的一篇：流程、例子、没有终端时的写法、要用户同意的步骤。不照抄参数表，也不写项目的分层、代码约定；其他共享包只在末尾的索引里各占一行，新增了包要补上。命令和参数对不上时 `test/skill.test.ts` 会失败，行为变了它查不出来
- 例子里的命令输出都是实际运行得到的：改了输出、报错文字，把文档里对应的例子重新跑一次贴回去
- 还没做的阶段、还没定的事在 [实施方案](./roadmap)；推翻了已有的设计，在 [架构决策：ruleo CLI](/design/decisions/ruleo-cli) 里加一条修订
