# ruleo 的命令

`ruleo` 来自 `@ruleo/cli`。装在项目里的用 `pnpm ruleo <命令>` 调用，全局安装的去掉 `pnpm`；`package.json` 的脚本里直接写 `ruleo <命令>`。怎么装见 [安装、卸载和更新](./install)，怎么用见 [使用](./usage)，这一页按条目查。

```
用法：pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]

命令：
  check               跑所有检查，汇总结果（check）
    check typecheck   类型检查：各包的 typecheck 脚本（check）
    check lint        lint：各包的 lint 脚本（check）
    check lint:style  样式检查：各包的 lint:style 脚本（stylelint）（check）
    check depcheck    依赖方向和依赖卫生：各包的 depcheck 脚本（check）
    check knip        没人用的文件、导出和依赖：根目录的 knip 脚本（check）
    check test        测试：各包的 test 脚本（check）
    check turbo       turbo 里声明的任务，配置和脚本实际做的事对得上（turbo-discover）
  info                项目结构：仓库和各包的类型、分层表、目录约定（info）
    info project      仓库形态，每个包的目录、框架和脚本（info）
    info layers       分层表和目录约定：每层的目录、放什么、可以引用哪些层（info）
  turbo-discover, td  扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了（turbo-discover）
  run, r              列出各包的脚本，搜索、选一个运行（run）
  create              从模板仓库创建项目，lint、检查、hooks、测试都已配好（create）
  upgrade-template    让已经创建的项目跟上新的模板：把模板的改动合并进来，两边都改过的报出来（create）
  generate, g         按模板仓库里的生成器生成页面、组件等常用代码（generate）
    generate list     列出生成器，每个带一条能直接运行的用法（generate）
    generate new      按一个生成器新建文件；只新建，有冲突时一个都不写（generate）
  templates           新建自己的模板仓库，给 create 和 generate 用（templates）
    templates init    新建一个模板仓库，带 Vue、React 的项目模板和页面、组件、hook 生成器（templates）
  ai                  把团队仓库里的 rules、skills、MCP 和 hooks 同步进各个 AI 工具（ai）
    ai init           接入团队仓库：克隆到 ~/.ruleo/ai/、记下配置，不写任何工具的文件（ai）
    ai pull           拉取团队仓库，写进各个 AI 工具；只改 ruleo 自己写过的（ai）
    ai status         不拉取，列出和团队仓库还差什么；有差别时退出码 1（ai）
    ai push           把改过的、新建的 rules 和 skills 推到团队仓库的新分支（ai）
    ai approve        看团队的 hook 和 skill 会自动执行什么，同意以后 pull 才写进工具（ai）
    ai auto-sync      会话开始时自动在后台 pull，默认关；可以随时开关（ai）
    ai role           看有哪些角色、选自己的角色，下次 pull 生效（ai）
    ai pin            固定在团队仓库的某个分支、tag 或提交，下次 pull 生效（ai）
    ai unpin          解除固定，跟着团队仓库的默认分支（ai）
    ai install        把单独卸载过的工具加回来（ai）
    ai uninstall      撤回 ruleo 写过的内容，可以只撤某几个工具的（ai）
  self-update, up     更新 ruleo 自己（self-update）
  changelog           看 ruleo 的更新日志（self-update）
  completion          装上 shell 的命令补全，支持 zsh、bash、fish（completion）
  bug, issue          把 ruleo 最近出的错整理成 issue：复制内容，打开新建 issue 的页面（bug）

全局参数：
  -h, --help          查看用法
  --json              输出 JSON（报错也是）
  --patch             只输出各项给出的改法（git diff）
  --debug             在 stderr 打印每一步做了什么、花了多久，报错带堆栈

运行 pnpm ruleo <命令> --help 查看命令的参数，pnpm ruleo <命令> <子命令> --help 查看子命令的。
```

命令的用法以 `--help` 为准；`pnpm ruleo --help --json` 输出结构化的命令列表（每条命令和子命令的参数、来自哪个插件；带子命令的命令用 `multiple` 写明一次能不能执行几条，默认的那一条在 `defaultSubcommand`；有别名的命令和子命令带 `aliases`；把参数原样转发的命令带 `passthrough: true`）。

## 所有命令共用的约定 {#conventions}

语法是 `pnpm ruleo [全局参数] <命令> [子命令] [参数]`。全局参数写在哪里都行，命令自己的参数写在命令名后面。

有的命令下面挂着子命令（插件用 `subcommands` 声明，`pnpm ruleo --help` 里缩进列在命令下面，写成 `命令 子命令`）。每条子命令有自己的帮助：`pnpm ruleo check lint --help`。按一次能执行几条分两种：

|                      | 一次可以执行几条                                      | 每次只执行一条                                                     |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| 内置的               | `check`、`info`                                       | `generate`、`ai`                                                   |
| 不写子命令时         | 全部执行，结果汇总成一份                              | 执行默认的那一条；没有默认的，要写子命令                           |
| 写几个名字           | 只执行这几条，按写的顺序输出                          | 第二个词起是这条子命令的位置参数                                   |
| 参数                 | 几条共用，写在子命令名前后都行                        | 每条有自己的，写了别的子命令的参数报 `UNKNOWN_OPTION`              |
| 子命令名写在哪       | 命令名后面任意位置：`pnpm ruleo check --changed lint` | 紧跟在命令名后面，中间只能有全局参数：`pnpm ruleo ai pull --force` |
| 其中一条自己出错时   | 只影响它，其他的照常给出结果                          | 就是整个命令出错                                                   |
| 别的插件能不能往里加 | 能，帮助里标出来自哪个插件                            | 不能                                                               |

`--json` 里每一条的 `name` 是全名，如 `"check lint"`、`"ai pull"`。

命令和子命令可以有别名（插件在声明里写 `aliases`），命令行上写别名和写名字一样：`pnpm ruleo g new` 就是 `pnpm ruleo generate new`。内置的别名是 `td`（`turbo-discover`）、`g`（`generate`）、`up`（`self-update`）、`r`（`run`）、`issue`（`bug`）。输出里一律用名字，别名只出现在帮助里。

每次只执行一条的，参数写在了子命令名前面时，报错里给出改好的命令：

```
$ pnpm ruleo ai --scope user pull
把子命令名 pull 挪到 ai 后面、参数前面：pnpm ruleo ai pull --scope user。
```

只写命令名时，后面直接写的参数归默认的那一条：`pnpm ruleo ai --scope user` 等于 `pnpm ruleo ai status --scope user`。下面的 `release` 是 [插件 API](/cli/plugin-api#subcommands) 里的示例插件，看得到默认的是哪一条：

```
$ pnpm ruleo release --help
用法：pnpm ruleo release [子命令] [参数] [--json] [--patch] [--debug]

发布相关的操作（release）

子命令（不写时执行 status）：
  publish             发布一个应用
  status              各应用最近一次发布的版本

运行 pnpm ruleo release <子命令> --help 查看子命令的参数。
```

| 全局参数       | 作用                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `--json`       | stdout 上只有一份 JSON，报错也是                                                                                        |
| `--patch`      | stdout 上只有各项给出的改法（git diff），可以交给 `git apply`                                                           |
| `--debug`      | 在 stderr 打印 [用的是哪一份 ruleo](#which-ruleo)、每一步做了什么、花了多久，报错带原因和堆栈；也可以设 `RULEO_DEBUG=1` |
| `--help`、`-h` | 帮助，不执行                                                                                                            |

| 退出码 | 意思                                                             |
| ------ | ---------------------------------------------------------------- |
| `0`    | 通过                                                             |
| `1`    | 发现了问题（有一条没通过）                                       |
| `2`    | 命令本身出错：参数写错、配置写错、工具没装、某条子命令自己出错了 |

- 结果只写到 stdout，整个运行写一次；日志和调试信息写到 stderr
- 文字输出里每条命令或子命令一行状态，后面是它的正文；正文分了段（中间有空行）的，和下一条之间也空一行
- 用了 `--patch` 却一份补丁都没有时，stdout 是空的，在 stderr 说明是哪几条没有给出补丁；退出码照常
- 没有接着终端时不提问，缺参数直接报错
- 按 Ctrl+C 或被终止时不输出结果，退出码是 `130` / `143`
- 例外是 `run` 运行脚本时：stdout 和 stdin 交给脚本，退出码是脚本的退出码，不输出状态行
- 报错的第一行是一句完整的改法；`--json` 时报错是 `{ "ok": false, "error": { "code", "kind", "message" } }`，`code` 是稳定的；加了 `--debug` 时多一个 `detail`，里面是原因和堆栈
- 多半是 ruleo 自己的问题时（`INTERNAL`、`UNCAUGHT`，内置命令的 `PLUGIN_CRASHED` 等），报错后面多一行「这多半是 ruleo 自己的问题：运行 pnpm ruleo bug 把它整理成 issue。」，`--json` 里是 `error.report: { "to": "ruleo", "command": "pnpm ruleo bug" }`，这次的报错同时记进 `~/.ruleo/bugs/`（见 [bug](#bug)）。外部插件出的错（包括它里面没接住的异常）提示「这是插件「名字」出的错，请联系它的维护者。」，`--json` 里是 `error.report: { "to": "plugin", "plugin": "名字" }`，不记。参数、配置写错不提示
- 有讲怎么改的文档时，报错的最后一行是 `文档：<地址>`，`--json` 里是 `error.docs`（完整的地址）。内置命令的报错链到这一页里这个命令的那一节，参数写错链到 [这一节](#conventions)；外部插件的链到它自己写的地址。ruleo 的文档站还没部署，现在内置命令的报错不带链接

### 运行中的状态 {#progress}

超过 0.2 秒还没有结果时，终端里会显示正在做什么，结果出来之前清掉。几条子命令一起跑的（`check`、`info`）每条一行，先跑完的先变成自己的结果：

```
⠖ check lint  经 turbo 在 12 个包里运行 lint
· check test  等前面的检查跑完
✓ check knip
✗ check turbo
```

一次只执行一条的显示正在做的那一步，如 `⠖ 拉取团队仓库`。知道一共要做多少的步骤，说明后面有进度条：

```
⠖ 下载模板 ━━━━━━━━━━────────── 6/12 50%
```

| 开头     | 意思                                                                           |
| -------- | ------------------------------------------------------------------------------ |
| `⠖` 转圈 | 正在运行                                                                       |
| `·`      | 还没轮到，在等别的先跑完                                                       |
| `✓`      | 通过                                                                           |
| `⚠`      | 通过，但有警告，警告写在前面；退出码仍然是 `0`，`--json` 里的 `status` 是 `ok` |
| `✗`      | 发现了问题                                                                     |
| `!`      | 命令本身出错                                                                   |

后四种和结果的状态行是同一套。状态画在 stderr 上，只在人对着终端看时才有：stderr 接着管道或文件、由 [agent](#agent) 运行、设了 `CI`、`TERM=dumb` 时，stderr 里只有日志和报错，警告前面写「警告：」。

### 文字输出的颜色 {#color}

文字输出在终端里带颜色，给程序读的时候是纯文本：

| 情况                                    | 上不上色                                                  |
| --------------------------------------- | --------------------------------------------------------- |
| stdout 接着终端                         | 上                                                        |
| stdout 接着管道，或重定向到文件         | 不上                                                      |
| 由 [agent](#agent) 运行                 | 不上                                                      |
| 设了 `NO_COLOR`（非空），或 `TERM=dumb` | 不上                                                      |
| 设了 `FORCE_COLOR`（非空）              | 听它的：`0`、`false` 是不上，其他值是上；比上面几条都优先 |
| `--json`、`--patch`                     | 从不上                                                    |

状态行由 ruleo 上色（`✓` 绿，`⚠` 黄，`✗` 和 `!` 红，名字加粗）；正文的颜色由各条命令自己加，`run` 的选择列表也一样，都按同一个开关。stderr 上的（运行中的状态、警告、报错）规则一样，看的是 stderr 接没接着终端。

agent 的环境变量会被子进程继承：从 agent 会话里打开的 shell 里，人对着终端看也是纯文本。这时设 `FORCE_COLOR=1`。

### 怎么认出 agent {#agent}

看 agent 工具运行命令时设的环境变量，有一个就算（空的、`0`、`false` 不算），认得 Claude Code、Cursor、Codex、GitHub Copilot 和 Antigravity。清单和来源见 [怎么知道提交者是 agent](/guide/git-hooks/ai-agents#detect)，和 Git hooks 用的是同一份。

由 agent 运行时不上色、不提问（`run` 不打开选择列表），[`ai approve`](#ai-hooks) 一律拒绝。agent 打开的终端里，你自己敲的命令也会算成 agent 的，换一个普通的终端再运行。

### 用哪一份 ruleo {#which-ruleo}

全局安装的 `ruleo` 在装了 ruleo 的项目里运行时，交给项目里的那一份执行（同一个进程，参数、输出、退出码都是那一份的）。怎么用见 [安装：两种都装了](/cli/install#both)。

| 情况                                                                     | 用哪一份               |
| ------------------------------------------------------------------------ | ---------------------- |
| 当前目录往上的 `node_modules/@ruleo/cli` 和正在运行的不是同一个包目录    | 项目里的，不管版本高低 |
| 项目里没装、装的就是正在运行的这一份                                     | 正在运行的             |
| 命令是 `self-update`、`up`、`changelog`                                  | 正在运行的             |
| 设了 `RULEO_USE_GLOBAL`（非空，不是 `0`、`false`）                       | 正在运行的             |
| 项目里的装得不完整：读不到 `package.json`，或 `bin.ruleo` 指向的文件不在 | 正在运行的             |
| 命令是正在运行的这份的内置命令，项目里的那份的清单里没有它               | 正在运行的             |

内置命令的清单是 `@ruleo/cli` 的 `package.json` 里的 `ruleoCommands`（命令名和别名）。只按命令名比，子命令不比；不在清单里的命令（团队插件的命令、补全用的 `__complete`）照样交，由项目里的那份按 `ruleo.config.ts` 认；项目里的太旧、`package.json` 里还没有这个字段时判断不了，也照样交。

只比名字有一个后果：团队插件的命令和全局的新加的内置命令同名、而项目里的那份还没有这条内置命令时，这条命令会退回全局的执行。全局的读项目配置时发现插件的命令和内置命令重名（`COMMAND_CONFLICT`）：一般直接报错；`create`、`completion` 这类不依赖项目配置的内置命令只警告，执行的是内置的那条。这时用 `pnpm ruleo <命令>` 运行项目里的那份，或者给插件的命令换个名字，以后升级项目里的 ruleo 时反正也要换。

`--debug` 时 stderr 的第一行写明用的是哪一份、什么版本（包目录），没交的写明原因。

交过去是在同一个进程里，ruleo 在进程里记下交出去的是哪一份，项目里的那一份看到就不再往下交，防止来回交。不用环境变量：插件起的子进程（如另一个项目里的 ruleo）继承不到，照常判断。

### 留在后台的子进程 {#leftover-children}

命令结束时，插件起的子进程还没结束（起了没等它），ruleo 退出以后它会留在后台接着运行，没人管。这时 stderr 上多一行警告，写明是哪条命令（哪个插件）留下的：

```
⚠ deploy（release）起的 1 个子进程还没结束，ruleo 退出以后它会留在后台接着运行：插件要等它结束再返回，或者在 context.signal 触发时结束它。
```

- 只给终端前的人看：stderr 接着终端、不是 [agent](#agent)、没设 `CI`；加了 `--debug` 时都给。不改变退出码和 stdout
- 按 Ctrl+C 或被终止时不提醒：信号发给了整个前台进程组，子进程自己也收到了
- 定时器、没关的连接这类 ruleo 退出时一起结束的，只在 `--debug` 时列出来：`[ruleo] 退出时还有这些资源没有释放：Timeout ×2`
- ruleo 自己在后台检查新版本的进程、`foreground` 交出终端的子进程不算：前者本来就要留在后台，后者已经等它结束了

## check {#check}

```
用法：pnpm ruleo check [子命令...] [--changed] [--json] [--patch] [--debug]
```

| 参数          | 作用                                                           |
| ------------- | -------------------------------------------------------------- |
| `[子命令...]` | 只跑写了名字的几条：`pnpm ruleo check lint test`；不写就全部跑 |
| `--changed`   | 只查这次改动影响到的包，规则见 [下面](#changed)                |

### 子命令 {#check-items}

| 子命令             | 来自           | 跑什么                                                                           | 跳过的情况                                                                                                         |
| ------------------ | -------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `check typecheck`  | check          | 各包的 `typecheck` 脚本                                                          | 没有包有这个脚本                                                                                                   |
| `check lint`       | check          | 各包的 `lint` 脚本                                                               | 同上                                                                                                               |
| `check lint:style` | check          | 各包的 `lint:style` 脚本（stylelint）                                            | 同上：没有样式的包没有这个脚本                                                                                     |
| `check depcheck`   | check          | 各包的 `depcheck` 脚本                                                           | 同上                                                                                                               |
| `check knip`       | check          | 根目录的 `knip` 脚本，只跑一次                                                   | 根目录没有这个脚本；`--changed` 时没有包受影响                                                                     |
| `check test`       | check          | 各包的 `test` 脚本                                                               | 没有包有这个脚本                                                                                                   |
| `check i18n`       | check          | 各包的 `i18n` 脚本（模板里写的是 `x18n check`）                                  | 同上：没用 i18n 的包没有这个脚本                                                                                   |
| `check turbo`      | turbo-discover | 和 `pnpm ruleo turbo-discover --check` 同一套判断，只看仓库根目录的 `turbo.json` | 没有 `turbo.json`；`--changed` 时改动没碰任何 JSON 文件（`package.json`、`turbo.json`、`tsconfig` 和它继承的配置） |

脚本怎么运行：

| 项目                                                                                          | 做法                                                                                   |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 根目录有 `turbo.json`（或 `.jsonc`）                                                          | 先问 turbo 会安排哪些包（`--dry=json`），再经 turbo 运行要查的那几个，没变的包命中缓存 |
| 有 `turbo.json`，但 turbo 没有安排某个包的这个任务（没声明、只给别的包声明了、包没写 `name`） | 那些包改成下面的逐包运行                                                               |
| 没有 turbo                                                                                    | 在每个有这个脚本的包里 `pnpm run <脚本>`，同时最多 4 个包                              |

- monorepo 的根目录不算一个包，它的同名脚本不跑。例外：没有 turbo，而且根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包（根目录本身是应用）；或者 `turbo.json` 里声明了 `//#脚本名`（`turbo run` 也会跑它）
- `i18n`、`lint:style`、`depcheck` 通过但有警告时（漏翻译、没写减弱动态效果、没人用的文件），状态是 `⚠`，正文列出工具的输出，退出码仍然是 `0`。`lint` 的警告本来就算失败，`test` 的输出不看
- 失败却没有任何输出时（被信号杀死，包括只有 shell 打印的一行 `Killed`，或 Node 版本不对、pnpm 自己拒绝运行），`output` 里写明怎么结束的、到哪里看原因
- 不是 monorepo 时，跑的就是根目录这一个包的脚本
- 内置的子命令一个接一个跑，所以排在后面的，`durationMs` 里包含等前面的时间

### --changed 的范围 {#changed}

| 问题                 | 规则                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------- |
| 改动                 | 当前分支从主分支分叉之后的全部改动：分支上的提交、未提交的改动（暂存和未暂存）、未跟踪的文件 |
| 主分支               | `origin/HEAD`（远端的默认分支），其次本地和远端的 `main`、`master`                           |
| 影响到的包           | 改动的文件所在的包，加上依赖它们的包（`workspace:` 依赖，一层一层往外）                      |
| 不属于任何子包的文件 | 改了就算所有包受影响；只有 `*.md` 例外                                                       |
| 删除、改名           | 删除的文件也算改动；改名按「删除 + 新增」算，两边所在的包都受影响                            |
| 嵌套的 git 仓库      | 放在项目里的另一个仓库或 worktree，里面的文件不算这个项目的改动                              |

### 输出 {#check-output}

每条子命令一行状态，后面是它的问题和正文：

```
✗ check typecheck（check）
  - 按下面的输出修复 根目录（my-app）的 typecheck 报错。
  根目录（my-app）：
    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
```

| 开头 | 意思                                                         |
| ---- | ------------------------------------------------------------ |
| `✓`  | 通过，或跳过（下一行写了原因）                               |
| `⚠`  | 通过，但有警告（写在 stderr，工具的输出在正文里）            |
| `✗`  | 发现了问题                                                   |
| `!`  | 这条子命令自己出错了（工具没装、turbo 跑不起来），其他的照常 |

### --json 的字段 {#check-json}

```json
{
  "ok": false,
  "items": [
    {
      "name": "check typecheck",
      "plugin": "check",
      "status": "issues",
      "durationMs": 610,
      "ok": false,
      "issues": [{ "message": "按下面的输出修复 根目录（my-app）的 typecheck 报错。" }],
      "data": {
        "script": "typecheck",
        "runner": "pnpm",
        "packages": [{ "name": "my-app", "dir": ".", "ok": false, "output": "…" }]
      }
    }
  ]
}
```

| 字段                    | 含义                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ok`                    | 全部通过                                                                                                                                                   |
| `items[].name`          | 全名：`check 子命令`                                                                                                                                       |
| `items[].plugin`        | 来自哪个插件                                                                                                                                               |
| `items[].status`        | `ok` 通过、`issues` 发现问题、`error` 这条子命令自己出错了（此时带 `error`，没有 `data`）                                                                  |
| `items[].durationMs`    | 耗时（毫秒），包含排队等前面几条的时间                                                                                                                     |
| `items[].issues`        | 每个出错的包一条；任务的 `dependsOn` 带进来的别的脚本失败时，也各有一条                                                                                    |
| `items[].data.script`   | 跑的是哪个脚本                                                                                                                                             |
| `items[].data.runner`   | 这次是怎么跑的：`turbo`、`pnpm`，或者 `mixed`（一部分包经 turbo，turbo 没有安排的用 pnpm）                                                                 |
| `items[].data.packages` | 查了哪些包：`name`、`dir`（相对仓库根目录，根目录是 `.`）、`ok`，失败的、有警告的带 `output`；失败的是 `dependsOn` 带进来的别的脚本时，`script` 是它的名字 |
| `items[].text`          | 文字输出里的那段正文；通过、没有要说的时是空字符串或没有                                                                                                   |
| `items[].data.skipped`  | 跳过时才有，写着原因                                                                                                                                       |

现在的 `issues` 是每个包一条，问题的细节在 `output` 里，是工具的原始输出。以后会解析成每个问题一条（文件、行号、规则名）。

`check turbo` 的 `data` 是 `turbo-discover` 的完整结果，见 [下面](#turbo-discover)。

## info {#info}

```
用法：pnpm ruleo info [子命令...] [--json] [--patch] [--debug]
```

给出项目的结构，只描述、不检查：读得出来退出码就是 `0`。没有自己的参数；写了子命令的名字只看那几块，如 `pnpm ruleo info layers`。在仓库的哪个目录运行，给的都是整个仓库。

| 子命令         | 来自 | 给出什么                                                     | 数据从哪来                                                        |
| -------------- | ---- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| `info project` | info | 单包还是 monorepo、有没有 turbo、包管理器、Node 版本；每个包 | 各包的 `package.json`，根目录有没有 `turbo.json`                  |
| `info layers`  | info | 每个配了依赖检查的包：分层表、每层的目录建了没有、目录约定   | 包的 `.dependency-cruiser.*` 和项目装的 `@ruleo/depcruise-config` |

插件可以往 `info` 里加自己的子命令，输出里排在内置的后面，括号里是插件名。

文字输出每条子命令一块，例子见 [使用](/cli/usage#info)。每行不超过 100 列（汉字占两列），放不下的自己折行、续行对齐，所以窄一点的终端里表格也不会散；这个宽度是固定的，不随终端变，管道那头读到的和终端里看到的是同一份。

### info project {#info-project}

```json
{
  "monorepo": false,
  "turbo": false,
  "packageManager": "pnpm@10.18.1",
  "node": "^22.22.2 || ^24.15.0 || >=26",
  "packages": [
    {
      "name": "my-app",
      "dir": ".",
      "framework": "vue",
      "scripts": ["dev", "build", "typecheck", "lint", "depcheck", "test"]
    }
  ]
}
```

上面是 `items[0].data`。

| 字段                   | 含义                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `monorepo`             | 除了根目录还有别的包                                          |
| `turbo`                | 根目录有 `turbo.json` 或 `turbo.jsonc`                        |
| `packageManager`       | 根目录 `package.json` 的 `packageManager`，没写时没有这个字段 |
| `node`                 | 根目录 `package.json` 的 `engines.node`，没写时没有这个字段   |
| `packages`             | 所有包，根目录排第一个，其余按目录排序                        |
| `packages[].dir`       | 相对仓库根目录，根目录是 `.`                                  |
| `packages[].framework` | `vue` 或 `react`，认不出时没有这个字段                        |
| `packages[].scripts`   | `package.json` 里的脚本名                                     |

框架按依赖认：

| 情况                                                | 结果    |
| --------------------------------------------------- | ------- |
| `dependencies` 或 `peerDependencies` 里有 `vue`     | `vue`   |
| `dependencies` 或 `peerDependencies` 里有 `react`   | `react` |
| 只在 `devDependencies` 里有（测试样例、文档站用的） | 不算    |
| 两个都有                                            | 不猜    |

### info layers {#info-layers}

每个包目录下找 `.dependency-cruiser.{ts,mts,cts,js,mjs,cjs,json}`（按这个顺序取第一个），有的包各给一张表：

```json
{
  "packages": [
    {
      "name": "my-app",
      "dir": ".",
      "config": ".dependency-cruiser.ts",
      "framework": "vue",
      "sourceDirectory": "src",
      "layers": [
        {
          "name": "views",
          "directories": [
            { "path": "src/views", "exists": false },
            { "path": "src/pages", "exists": true }
          ],
          "description": "页面，组合组件和逻辑",
          "canImport": ["components", "composables", "stores", "api", "types", "utils"]
        },
        {
          "name": "stores",
          "directories": [{ "path": "src/stores", "exists": false }],
          "description": "Pinia store",
          "canImport": ["api", "types", "utils"]
        }
      ],
      "conventions": [
        {
          "paths": ["src/mocks/"],
          "description": "接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils",
          "rules": ["not-to-mocks", "msw-only-in-mocks", "mocks-only-to-api-types-utils"]
        }
      ]
    }
  ]
}
```

上面是 `items[0].data`，只留了两层和一条约定。

| 字段                         | 含义                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `packages`                   | 配了依赖检查、读得出分层的包                                                              |
| `packages[].config`          | 读的是哪个配置文件，相对包目录                                                            |
| `packages[].framework`       | `@ruleo/depcruise-config` 的预设名（`vue`、`react`）                                      |
| `packages[].sourceDirectory` | 源码目录，相对包目录                                                                      |
| `packages[].layers`          | 层，从上到下                                                                              |
| `layers[].directories`       | 属于这一层的目录（相对包目录，有别名时不止一个），`exists` 是项目里建了没有               |
| `layers[].description`       | 这一层放什么                                                                              |
| `layers[].canImport`         | 可以引用的其他层（层名）；同层之间总是可以                                                |
| `layers[].customized`        | 这一层在配置里改过的分层规则（整条替换，或加了 `exclude` 例外），没有时不出现             |
| `packages[].conventions`     | 分层以外的目录约定                                                                        |
| `conventions[].paths`        | 相对包目录：目录以 `/` 结尾，`*`、`<名字>` 表示任意一段；入口文件是包里实际有的那个       |
| `conventions[].rules`        | 检查这条约定的依赖检查规则，只列还生效的                                                  |
| `packages[].extraRules`      | 项目在配置的 `forbidden` 里另加的规则（预设里没有的），没有时不出现                       |
| `unreadable`                 | 配了依赖检查、但读不出分层的包：`name`、`dir`、`config` 和 `reason`（原因），没有时不出现 |
| `skipped`                    | 没有包配依赖检查时才有，写着原因，此时 `packages` 是空的                                  |

- 分层和约定由 `@ruleo/depcruise-config` 的 [`describeConfig`](/reference/depcheck/common#describe) 给出，按项目**生效的**配置算：改了 `sourceDirectory`、关掉的规则都反映出来
- 读不出含义的改动不猜，标出来：`customized` 里的规则被项目换成了自己写的或加了例外，`extraRules` 是项目另加的规则。`canImport` 仍按预设的规则算，文字输出里各有一行「注意」，实际以配置为准
- 文字输出里，一层有几个目录名时只列建了的；都没建时全部列出，后面写「（还没建）」

配置文件先找包目录下的 `.dependency-cruiser.*`；没有的话，看这个包的脚本里 `depcruise` 的 `--config`（或 `-c`）指到哪个文件。

| 情况                                                                  | 结果                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------ |
| 没有包配依赖检查                                                      | 这一项写「跳过」和原因，退出码 `0`                           |
| 配置不是用 `defineConfig(...)` 生成的（手写的、JSON、展开后重新拼的） | 不算错：这个包记在 `unreadable` 里，其他包照常给，退出码 `0` |
| 配置加载时出错                                                        | 这一项报错，`INFO_DEPCRUISE_CONFIG_FAILED`                   |
| 装的 `@ruleo/depcruise-config` 还没有 `describeConfig`                | 这一项报错，`INFO_DEPCRUISE_OUTDATED`                        |
| 装的 `@ruleo/depcruise-config` 加载不了（安装被中断、缺了依赖）       | 这一项报错，`INFO_DEPCRUISE_BROKEN`                          |

手写的配置是合法的用法，读不出分层的包单独列出来：

```
✓ info layers（info）

  根目录 · my-app
  读不出分层（.dependency-cruiser.cjs）：这份配置不是用 @ruleo/depcruise-config 的 defineConfig(...)
  生成的（手写的、JSON、展开后重新拼的都读不出来），分层以这个文件为准
```

报错只影响 `info layers` 这一条，`info project` 照常给出，退出码是 `2`：

```
! info layers（info）出错了
  修正 .dependency-cruiser.ts 里的错误后重试：info 要加载它来读分层。
  sourceDirectory 写错了
```

## turbo-discover {#turbo-discover}

```
用法：pnpm ruleo turbo-discover [--check] [--verbose] [--json] [--patch] [--debug]
```

| 参数        | 作用                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| `--check`   | 有「配置可疑」时以 1 退出；不带时只是报告，退出码是 0                                                          |
| `--verbose` | 列出每个脚本的类别和判断依据                                                                                   |
| `--patch`   | 只输出对 `turbo.json` 的改法，路径从 git 仓库的根目录写起；没有确定的改法时 stdout 是空的，stderr 里有一句说明 |
| `--json`    | `items[0].data` 是完整的结果：`root`、`packageCount`、`scripts`、`fixes`                                       |

报告怎么读、人工判断怎么写，见 [指南：turbo-discover](/guide/turbo)。

## run {#run}

```
用法：pnpm ruleo run [<package>] [<script>] [<args...>] [--json] [--patch] [--debug]
```

| 参数        | 作用                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<package>` | 哪个包，写法见下表；只写这一个时当作搜索词，预先填进列表的搜索框；写 `-` 或 `_` 时再运行一次 [上一次的脚本](#run-again)                                                               |
| `<script>`  | 脚本名，要写全；写了就直接运行，不打开列表                                                                                                                                            |
| `<args...>` | 传给脚本的参数，写在 `--` 后面；`--json` 这类全局参数写在 `--` 后面时也原样交给脚本                                                                                                   |
| `--json`    | 列出脚本，`items[0].data` 是 `[{ package, dir, script, command, description? }]`（`description` 来自 [脚本说明](#script-descriptions)，没有说明时没有这个字段）；写了包就只列这个包的 |

| `<package>` 的写法 | 例子                    |
| ------------------ | ----------------------- |
| 包名               | `@ruleo/cli`            |
| 相对根目录的目录   | `packages/cli`、`.`     |
| 去掉 scope 的短名  | `cli`，只有一个包叫它时 |

| 情况                          | 做什么                                       |
| ----------------------------- | -------------------------------------------- |
| `--json` 又写了脚本或 `-`     | 报错 `RUN_JSON_WITH_SCRIPT`                  |
| `--json`                      | 列出脚本                                     |
| `<package>` 是 `-` 或 `_`     | 再运行一次上一次的脚本                       |
| 写了包和脚本                  | 直接运行                                     |
| 接着终端                      | 打开列表                                     |
| 以上都不是（CI、agent、管道） | 报错 `RUN_NO_TERMINAL`；写了包就列出它的脚本 |

运行脚本时：

- 在包目录里起 `pnpm run <脚本> [参数…]`，stdin、stdout、stderr 都交给它；从仓库里哪个目录起都和 `cd 包目录 && pnpm run <脚本>` 一样，pre / post 钩子照跑
- Windows 上 pnpm 是 `pnpm.cmd`，经 `cmd.exe` 起，参数照原样交给脚本
- 从列表里选出来的，先在 stderr 打一行不用再选的命令 `下次直接运行：pnpm ruleo run <包> <脚本>`（子包写包名，根目录写 `.`，没写 `name` 的写目录）；直接写了包和脚本、再运行一次的没有这一行
- 先在 stderr 打一行等价的命令（不上色）：子包是 `$ pnpm --filter <包名> run <脚本> [参数…]`（`package.json` 没写 `name` 的是 `$ pnpm -C <绝对路径> run …`，`--filter` 找不到它），根目录是 `$ pnpm -w run <脚本>`（不是 monorepo 时没有 `-w`）
- 退出码是脚本的退出码；脚本被信号结束时是 128 + 信号编号
- 按 `Ctrl+C` 时由脚本自己处理，ruleo 等它退出；只发给 ruleo 的 SIGTERM 转给脚本
- 起脚本之前记下这次运行的是什么，见下面的 [再运行一次](#run-again)

### 再运行一次 {#run-again}

`pnpm ruleo run -`（`_` 也一样）再运行一次这个仓库上一次运行的脚本，不提问，没有终端时也能用：

- 每次运行脚本之前记下包的目录、脚本名和参数，直接写的、从列表里选的、`-` 再运行的都记；失败了、按 `Ctrl+C` 停下的也算
- `-` 后面写了参数就换成这次的，并记成新的参数（`pnpm ruleo run - -- --watch`，`--` 可以省略）；没写就用上次的
- 记在 `~/.ruleo/run/last.json`，按仓库根目录（`ruleo.config.ts` 所在的目录）分，每个仓库只记最后一次，最多留最近用过的 50 个仓库；记不下来不影响运行脚本，删掉它等于没运行过
- 还没运行过（或记录读不出来）时报错 `RUN_NO_HISTORY`；上次的包或脚本已经删了时，和直接写包和脚本一样报 `RUN_UNKNOWN_PACKAGE` / `RUN_UNKNOWN_SCRIPT`

列表里：

| 按键                                    | 作用                                                      |
| --------------------------------------- | --------------------------------------------------------- |
| 文字、`Backspace`、`←` `→`、`Ctrl+U` 等 | 搜索（编辑键和 shell 里一样，由 readline 处理）           |
| `↑` `↓`                                 | 移动                                                      |
| `Enter`                                 | 运行选中的；没有匹配时提示 `no matching script`，列表留着 |
| `Esc`、`Ctrl+C`、搜索框空着时 `Ctrl+D`  | 取消，以 130 退出，ruleo 不输出                           |

- 列出根目录和每个包 `package.json` 里的脚本，根目录第一，其余按目录排序；当前目录所在的包排在前面
- 不列由包管理器自动执行的脚本：安装、打包、发布时的生命周期脚本（`prepare`、`prepack`、`postinstall`、`prepublishOnly` 等），和同一个包里有对应脚本的 `pre<脚本>` / `post<脚本>`（有 `build` 时的 `prebuild`）。`version`、`publish` 常有人手动运行，照常列出。要运行没列出来的，写全包和脚本：`pnpm ruleo run cli prepack`；`--json` 里也有它们
- 搜索看包名、脚本名和 [脚本说明](#script-descriptions)，不看命令的内容；空格隔开的每个词都要命中，按命中的方式排序（脚本名完全相同的最前，只命中说明的排在命中名字的后面）
- 同一个包的脚本排在一起：组按组里最匹配的一个排（当前目录所在的包在分数相同时优先），包名去掉 `@scope/`（去掉后和别的包重名时写全名），只写在每组的第一行和滚动后可见的第一行；光标所在行的竖线和脚本名用这个包的颜色、脚本名加粗（根目录用亮白）；当前目录所在的包标着 `◉` 和 `cwd`
- 写了说明的脚本，每行在脚本名后面显示说明（脚本名补齐成一列）；只有光标所在的行再显示命令，太长时按终端宽度截断（先保说明）
- 搜索框右边是脚本数，搜索时是「匹配数 / 总数」
- 一个脚本总是占一行：终端放不下时截断包名和脚本名，先截包名
- 列表最多 12 行（终端矮时更少），光标尽量在中间；改了搜索词，光标回到最匹配的一个
- 选中后列表收起成一行留在屏幕上：包名（同样去掉 `@scope/`）和脚本名；取消后什么都不留

### 脚本说明 {#script-descriptions}

脚本是做什么的，`ruleo run` 的列表里显示、能搜到，`--json` 里也带着。常见的脚本名内置了说明，不用配置：`dev`、`build`、`preview`、`test`、`typecheck`、`lint`、`lint:fix`、`lint:style`、`depcheck`、`knip`、`i18n`、`verify`、`format`、`prepare`、`prepack`、`docs:dev`、`test:e2e`、`test:repeat`。

别的脚本，或者说明不合适时，在根目录的 `ruleo.config.ts` 的 `scriptInfo` 里写。`common` 是通用的，按脚本名对每个包里的同名脚本都生效；`packages` 针对某一个包，覆盖通用的。两处都是「脚本名 → 说明」：

```ts
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  scriptInfo: {
    common: {
      dev: '启动开发服务器',
      build: '构建',
    },
    packages: {
      '@ruleo/docs': { dev: '启动文档站' },
      '.': { verify: '跑全部检查' },
    },
  },
})
```

| 字段                                | 作用                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `scriptInfo.common.<脚本名>`        | 通用的说明：每个包里叫这个名字的脚本都用它，优先于内置的；写成 `''` 去掉内置的；没有包有这个脚本也不报错 |
| `scriptInfo.packages.<包>.<脚本名>` | 这个包的说明，优先于通用的；写成 `''` 去掉通用的说明                                                     |
| `scriptInfo.packages` 的键          | 包名、相对根目录的目录（`packages/cli`）或 `.`（根目录）                                                 |

形状不对时（说明要写成字符串、`scriptInfo` 里写了 `common`、`packages` 以外的键）报 `CONFIG_INVALID`。`scriptInfo.packages` 里写了仓库里没有的包、包里没有的脚本时，那条说明不生效，`run` 每次运行都打一条警告说怎么改；别的命令照常运行，不受影响。

说明里的换行和连续空白压成一个空格，列表里一个脚本占一行。

## deps {#deps}

```
用法：pnpm ruleo deps [list | update | catalog] [参数]
```

依赖的版本：查、升级、提取到 catalog。每次执行一条子命令，不写时执行 `list`。只支持 pnpm，要先 `pnpm install` 过。

### deps list {#deps-list}

列出有新版本的依赖，不改文件，退出码是 0。有没有新版本由 `pnpm outdated` 判断，所以 `minimumReleaseAge`、`updateConfig.ignoreDependencies` 和 `.npmrc` 里的私有源都生效。每个依赖是三种状态之一：

| `status`     | 意思                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `compatible` | 不跨大版本。和 `^` 的规则一致：`0.x` 的次版本、`0.0.x` 的修订号算大版本                                                               |
| `major`      | 跨大版本，升之前看 changelog                                                                                                          |
| `blocked`    | 全部一起升时会冲突，`reason` 写明是谁不允许：同一个包里别的依赖的 `peerDependencies`，或根目录 `engines.node` 里有新版本不支持的 Node |

最新版本是大版本时，还会看现在的大版本里有没有新的，有就两条都列。比如 pinia 是 `^3.0.3`，最新 4.1.1：「可以直接升」里是 `^3.0.4`，「大版本」里是 `^4.1.1`。

- 写死的版本（`3.0.3`）也在它的大版本里找；写 `~` 的只找修订号，`~` 本来就是只收修订号的意思
- 几个包写了不同的大版本时，各找各的
- 预发布的、废弃的、发布不够久的（`minimumReleaseAge`）不列

文字输出里每种状态分成两组，同一种状态里每个依赖只出现一次：「几个包共用」直接列出来，后面写明是哪几个包（多于两个时写个数），版本写在 catalog 里的写 `catalog`；「各个包」是只有一个包写了的，按包排成树。只有一个包的项目不分组。`deps update` 的结果也这样排。

查询时显示进度条（`正在查新版本 ━━━━━━━━──────────── 40/99 40%`），每查完 10 个依赖前进一格。

终端里从新版本第一个变了的数字开始上色，和 npm-check-updates 的约定一样：<span style="color: #e5484d">红色</span>是大版本（`0.x` 的任何变化都算），<span style="color: #0891b2">青色</span>是次版本，<span style="color: #2f9e44">绿色</span>是修订号。`deps update` 的选择列表和结果里也这样标。

现在就已经对不上的 `peerDependencies` 不算冲突。版本要求的写法认不出来（如 `^3 | ^4`）、没查到新版本的要求、或依赖还没装时，不拦升级，在 stderr 打一条警告说明没有检查。`--json` 的 `data`：

```ts
interface ListData {
  updates: Update[]
  /** 有新版本，要手动改的 */
  manual: { name: string; latest: string; places: ManualPlace[] }[]
  /** ignoreDependencies 里的，没有查 */
  ignored: string[]
}

/** 写在哪个 catalog，或哪个包的哪个字段 */
type Place = { catalog: string } | { package: string; dir: string; field: string }

/**
 * unrecognized：版本的写法认不出来（如 `>=1 <3`），不知道升了该怎么写
 * separate：写了名字的 catalog，比别处低一个大版本，当成特意分开的
 * overridden：pnpm 的 overrides 固定了装哪个版本，只改这里没有用
 */
type ManualPlace = Place & {
  range: string
  reason: 'overridden' | 'separate' | 'unrecognized'
}

/** 最新的是大版本、现在的大版本里也有新版本时，同一个依赖有两条：compatible 和 major */
interface Update {
  name: string
  /** 升到哪个版本；几处升到的不一样时是最高的那个 */
  latest: string
  status: 'blocked' | 'compatible' | 'major'
  reason?: string
  /** 要改的每一处：在哪个 catalog（默认的叫 default），或哪个包的哪个字段 */
  changes: (Place & { from: string; to: string })[]
}
```

### deps update {#deps-update}

| 参数         | 作用                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `<names...>` | 升级这些依赖到最新版本，**会跨大版本**，可以用 `*` 匹配。有一个不能升就一个都不升，报错里写明原因 |
| `--minor`    | 只升到现在的大版本里最新的，会冲突的跳过。可以和 `<names...>` 一起写，不写名字时升全部            |
| `--all`      | 连大版本一起升级，会冲突的跳过                                                                    |
| `--patch`    | 不写文件、不安装，输出 git diff（不含 lockfile）                                                  |

`--all` 要单独写。都不写时在终端里选，没有终端（agent、CI、管道、`--json`）时报错。

- 版本前面的 `^`、`~`、`>=` 不变，只换版本号；`peerDependencies` 不动
- 写在 catalog 里的改 `pnpm-workspace.yaml`，只换那一处，注释和排版不动。写了名字的 catalog 里的版本比别处低一个大版本时（`catalogs.vue2` 写 `^2.7.0`，默认的 catalog 写 `^3.5.0`），当成特意分开的，不升到最新，列在「要手动改」里；`--minor` 照样在它自己的大版本里升
- 写在 pnpm 的 `overrides` 里、固定了版本的不改，列在「要手动改」里：只改 `package.json`，装的还是 `overrides` 的版本
- 改完运行 `pnpm install`，失败或被中断时还原改过的文件和 lockfile
- `--json` 的 `data` 是 `{ updated, blocked }`，两个都是上面的 `Update[]`

### deps catalog {#deps-catalog}

把直接写在各包 `dependencies`、`devDependencies`、`optionalDependencies` 里的版本挪到默认的 catalog，包里换成 `catalog:`，再运行 `pnpm install`。

| 参数         | 作用                                                                      |
| ------------ | ------------------------------------------------------------------------- |
| `<names...>` | 提取这些依赖，可以用 `*` 匹配；只有一个包在用的也提取                     |
| `--all`      | 提取全部两个以上的包在用的依赖，版本不一致的跳过                          |
| `--highest`  | 版本不一致的也提取，统一成最高的那个（和 `<names...>` 或 `--all` 一起写） |
| `--patch`    | 不写文件、不安装，输出 git diff（不含 lockfile）                          |

不写名字和 `--all` 时在终端里选；没有终端时只列出可以提取的，不改文件。

- catalog 里已经有这个依赖时，它的版本也算一处：都一样就只改包里的，不一样算版本不一致
- 统一版本会和别的依赖的 `peerDependencies` 冲突时，在 stderr 打警告，不拦
- 没有 `catalog` 时加在 `pnpm-workspace.yaml` 最后；已经有的，原来按名字排序就插在对应的位置，否则放最后
- 不动 `peerDependencies`、`workspace:`、git 地址和写了名字的 catalog（`catalog:vue2`）
- `--json` 的 `data` 是 `{ extracted, candidates }`：提取了的，和还可以提取的，每个有 `name`、`range`（catalog 里写的版本）、`consistent`、`catalog`（现在 catalog 里的版本，没有时不写）、`uses`

## i18n {#i18n}

```
用法：pnpm ruleo i18n [<args...>]
```

把命令名后面的参数原样交给项目里装的 [x18n](https://x18n.dev/)（`@x18n/cli`），i18n 文案的查询、改名、补齐、翻译都经它，命令和参数以 x18n 的文档为准。ruleo 不带 x18n，要在项目里安装，版本由模板固定。检查进 `pnpm ruleo check` 的是 [`check i18n`](#check-items)。

```bash
pnpm ruleo i18n                                 # 项目的状态，等于 x18n status
pnpm ruleo i18n check --json                    # 等于 x18n check --json
pnpm ruleo i18n search "Sign in" --json         # 按界面上的文字找 key
pnpm ruleo i18n rename app.title app.heading --dry-run
pnpm ruleo --help i18n                          # ruleo 对这条命令的说明
```

- 命令名后面的词一个不改交给 x18n，`--help`、`--json`、`--` 也是它的；ruleo 的全局参数只认写在 `i18n` 前面的。例外：ruleo 在解析参数之前就要定下报错格式和调试输出，所以 `--` 之前任何位置的 `--json` 会让 ruleo 自己的报错（如没装 x18n）按 JSON 输出，`--debug` 会同时打开 ruleo 在 stderr 上的调试输出
- 从当前目录往上到仓库根目录，用最近的 `node_modules/@x18n/cli`：子包自己装了就用子包的。用运行 ruleo 的同一个 Node 执行它的入口，在当前目录运行（x18n 自己从当前目录往上找配置）
- stdin、stdout、stderr 都交给 x18n，ruleo 不加状态行；退出码是 x18n 的退出码（`check` 发现错误是 1，用法错是 2，要做决定是 3，见 x18n 的文档）
- `--json`、`--patch` 写在了 `i18n` 前面时报 `PASSTHROUGH_GLOBAL_FLAG`：x18n 收不到它们

## create {#create}

```
用法：pnpm ruleo create [<directory>] [--template <值>] [--source <值>] [--ref <值>] [--json] [--patch] [--debug]
```

从模板仓库的 `templates.json` 里选一个模板，按层组合出新项目，`git init`，并把模板和来源写进项目的 `ruleo.config.ts`。`pnpm create @ruleo` 运行的就是这一条。参数、输出、`--json` 的字段和报错都在 [创建项目的参考](/reference/create)。

## upgrade-template {#upgrade-template}

```
用法：pnpm ruleo upgrade-template [--check] [--conflicts] [--source <值>] [--ref <值>] [--from <值>] [--json] [--patch] [--debug]
```

让用 `ruleo create` 创建的项目跟上新的模板：以创建时记下的提交为基准三方合并。`--check` 只查有没有更新，`--conflicts` 列出还没处理完的冲突；平时有更新会 [自动提示](#template-notice)。规则、`--json` 的字段和报错见 [创建项目的参考](/reference/create#upgrade)。

## generate {#generate}

```
用法：pnpm ruleo generate [子命令] [参数] [--json] [--patch] [--debug]

按模板仓库里的生成器生成页面、组件等常用代码（generate）

子命令（不写时执行 list）：
  list                列出生成器，每个带一条能直接运行的用法
  new                 按一个生成器新建文件；只新建，有冲突时一个都不写

运行 pnpm ruleo generate <子命令> --help 查看子命令的参数。
```

```
用法：pnpm ruleo generate list [--source <值>] [--ref <值>] [--json] [--patch] [--debug]
用法：pnpm ruleo generate new <generator> <name> [--set <值>] [--package <值>] [--source <值>] [--ref <值>] [--json] [--patch] [--debug]
```

| 参数              | 哪条子命令    | 作用                                                                                                         |
| ----------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `<generator>`     | `new`         | 必填，生成器名，`pnpm ruleo generate list` 列出全部                                                          |
| `<name>`          | `new`         | 必填，名字，原样当作路径用（`users/[id]`、`orders/OrderCard`），写法看生成器的例子                           |
| `--set 选项=值`   | `new`         | 生成器的选项，可以写多次。没声明的选项、写了两次的、不在可选值里的都报错                                     |
| `--package <包>`  | `new`         | 写到哪个包：包名或相对仓库根目录的目录。不写时是当前目录所在的包；在认不出框架的 monorepo 根目录运行时必须写 |
| `--patch`         | `new`         | 不写文件，输出新文件的 git diff，路径从 git 仓库的根目录算；有二进制文件时报错                               |
| `--source <地址>` | `list`、`new` | 临时换一个模板仓库：git 地址或本地目录（相对当前目录）。配置里的 `ref` 不跟过去                              |
| `--ref <版本>`    | `list`、`new` | 临时换一个分支、tag 或 commit                                                                                |

`--package`、`--source`、`--ref` 写了却是空的（多半是脚本里的变量没有值）时报 `GENERATE_EMPTY_OPTION`。

漏写 `new` 时，生成器名会被当成子命令名，报 `UNKNOWN_SUBCOMMAND`：

```
$ pnpm ruleo generate page orders/index --set title=订单
generate 没有 page 这个子命令：可以写 list、new，运行 pnpm ruleo generate --help 查看各自做什么。
```

`new` 怎么处理每个文件：

| 目标路径上现在有什么                                                           | 结果                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------ |
| 没有                                                                           | 新建                                       |
| 内容相同的文件                                                                 | 不动                                       |
| 内容不同的文件、目录、失效的链接，或上级路径不是目录、经符号链接指到了仓库外面 | 冲突：退出码 `1`，这次的文件**一个都不写** |

`new` 只新建文件，从不修改已有的文件，所以同一条命令重复运行的结果一样。写到一半失败（如磁盘满了）时，没写完的那个文件会删掉，已经写好的留着，再运行一次就补齐。

### 来源和名字规则 {#generate-config}

在 `ruleo.config.ts` 的 `generate` 里写：

```ts
export default defineConfig({
  generate: {
    source: 'git@git.example.com:web/templates.git',
    ref: 'v1.2.0',
    names: {
      component: {
        pattern: '[a-z0-9-]+/[A-Z][A-Za-z0-9]*Card',
        description: '组件名以 Card 结尾',
        example: 'orders/OrderCard',
      },
    },
  },
})
```

| 字段                         | 作用                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `source`                     | 模板仓库：git 地址，或相对仓库根目录的本地目录。本地目录没写 `ref` 时读工作区，包括没提交的改动         |
| `ref`                        | 分支、tag 或 commit，默认 `main`。写成 tag 或 commit，同一个项目每次生成的结果才一样                    |
| `names.<生成器>.pattern`     | 项目给名字加的规则，对整个名字匹配。和模板仓库自己的 `pattern` **两个都要符合**，所以只能收紧，不能放宽 |
| `names.<生成器>.description` | 必填。名字不符合时写在报错里，也显示在生成器列表里                                                      |
| `names.<生成器>.example`     | 代替模板仓库给的例子。模板的例子不符合项目规则时必须写，因为 agent 会照着例子写                         |

没写 `--source` 时，模板仓库按顺序取第一个有的：`ruleo.config.ts` 的 `generate.source`（连同 `generate.ref`）→ 创建项目时写上的 [`template.source`](/reference/create#provenance)（连同它的 `ref`）→ 默认的模板仓库 `https://github.com/yue1123/ruleo-templates.git`。`template` 里只有模板名、没有 `source` 时（创建时地址里带着密码就不会写）报 `GENERATE_NO_SOURCE`，不用默认的，免得悄悄拉错。所以用 `ruleo create` 创建的项目，不配置也能直接 `ruleo generate`。每一处的 `ref` 只配它自己的地址：写了 `--source` 时配置里的 `ref` 都不用。

私有仓库优先用本机的 SSH key 或 git 凭据，不用把密码写进地址；写了的话，输出、报错和 `--json` 里都换成 `***`，`ruleo create` 也不会把这样的地址写进 `ruleo.config.ts`。

### --json 的字段 {#generate-json}

| 命令                            | `items[0].data`                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `ruleo generate list`           | `{ source, generators: [{ generator, description, name, options, base, files \| frameworks }] }`                   |
| `ruleo generate new <生成器> …` | `{ generator, framework?, source, files: [{ path, status }] }`，`status` 是 `create`、`unchanged`、`conflict` 之一 |

这一项的 `name` 是全名 `generate list` 或 `generate new`。`data` 里的 `name` 是 `{ description, example, pattern?, project? }`，`project` 是 `ruleo.config.ts` 里加的规则；其余字段和 [generators.json](#generators-json) 里一样。

### generators.json {#generators-json}

生成器和 `create-ruleo` 的项目模板在同一个仓库里，根目录的 `generators.json` 放在 [`templates.json`](/reference/create#manifest) 旁边：

```json
{
  "schemaVersion": 1,
  "generators": {
    "page": {
      "description": "新建一个页面（约定式路由，src/pages/ 下）",
      "name": {
        "description": "页面路径，相对 src/pages/，不带扩展名",
        "example": "users/[id]",
        "pattern": "[a-z0-9\\[\\]/-]+"
      },
      "options": {
        "title": { "description": "页面标题", "required": true },
        "layout": {
          "description": "页面布局",
          "choices": ["default", "blank"],
          "default": "default"
        }
      },
      "frameworks": { "vue": "generators/page/vue" }
    },
    "package": {
      "description": "在 packages/ 下新建一个包",
      "name": { "description": "包的目录名，kebab-case", "example": "date-utils" },
      "base": "root",
      "files": "generators/package"
    }
  }
}
```

| 字段                  | 说明                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 生成器名（键）        | kebab-case                                                                                                                                                                                                         |
| `description`         | 必填，列表里显示                                                                                                                                                                                                   |
| `name.description`    | 必填，说明名字是什么                                                                                                                                                                                               |
| `name.example`        | 必填，一个能直接用的名字；要符合自己的 `pattern`                                                                                                                                                                   |
| `name.pattern`        | 正则（`u` 模式），对整个名字匹配，不用写 `^` 和 `$`                                                                                                                                                                |
| `options.<选项>`      | 选项名是 camelCase，不能叫 `name`、`path`、`directory`。字段有 `description`（必填）、`choices`（字符串的数组）、`default`（字符串）、`required`（`true` 或 `false`）；有 `choices` 时要写 `default` 或 `required` |
| `files`、`frameworks` | 二选一。`files` 是一个模板目录；`frameworks` 按 `vue` / `react` 各给一个目录，按目标包的依赖选                                                                                                                     |
| `base`                | `package`（默认）写到目标包的目录下；`root` 写到仓库根目录下，只能配 `files`                                                                                                                                       |

多写了不认识的字段会报错。

`pattern`（和 `ruleo.config.ts` 里的 `names.<生成器>.pattern`）不要把能重复的一段再整个重复，里面的分隔符又可有可无：`([a-z0-9]+-?)+` 遇到不符合的长名字时，要试的拆法随长度成倍增加，三十几个字符就会卡上十几秒。把分隔符写成每次重复必须有的：

| 想要的写法                 | 不要写              | 写成                          |
| -------------------------- | ------------------- | ----------------------------- |
| kebab-case                 | `([a-z0-9]+-?)+`    | `[a-z0-9]+(?:-[a-z0-9]+)*`    |
| 用 / 分隔的几段 kebab-case | `([a-z0-9]+[-/]?)+` | `[a-z0-9]+(?:[-/][a-z0-9]+)*` |

模板目录下的每个文件对应一个输出文件，路径照搬：

| 写法                   | 说明                                                                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 路径里的 `__变量__`    | 换成变量的值，如 `src/pages/__directory__/components/__name__/index.vue`。`__tests__`、`__mocks__`、`__snapshots__`、`__fixtures__` 原样保留 |
| 内容里的 `<%= 变量 %>` | 换成变量的值。只有这一种写法，不支持条件、循环；Vue 的 `{{ }}` 不受影响                                                                      |
| `.template` 后缀       | 输出时去掉。加上它，模板仓库自己的 lint 和类型检查就不会去查模板文件                                                                         |
| 能直接执行的文件       | 写出来也能直接执行；目标文件已经存在、只差这个权限的不动                                                                                     |
| 图片、字体等二进制文件 | 内容原样复制                                                                                                                                 |

| 变量            | `users/UserCard` 的值                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `path`          | `users/UserCard`                                                                                                 |
| `name`          | `UserCard`                                                                                                       |
| `directory`     | `users`；名字只有一段时是空的                                                                                    |
| 选项名          | `--set` 的值，没写时是 `default`                                                                                 |
| `变量.kebab` 等 | 大小写变换：`.pascal`（`UserCard`）、`.camel`（`userCard`）、`.kebab`（`user-card`）、`.constant`（`USER_CARD`） |

`.DS_Store`、`Thumbs.db`、`node_modules` 跳过；直接读本地 git 仓库的工作区时，`.gitignore` 忽略的也跳过。不能用符号链接：模板文件、模板目录和它的上级、`generators.json` 是符号链接时都报错，免得把使用者机器上别处的文件带进项目。

用了没有的变量或变换时报错，指出模板文件和第几行。模板仓库的 CI 应当把每个生成器在模板项目里实际生成一遍，再跑 `pnpm verify`。

## templates {#templates}

```
用法：pnpm ruleo templates init <directory> [--json] [--patch] [--debug]
```

新建一个模板仓库：写出两份清单（`templates.json`、`generators.json`）、一个共用的层、Vue 和 React 的项目模板，以及 `page`、`component`、`hook` 三个生成器，再 `git init`。不联网、不装依赖，在项目外也能用。怎么接着改见 [新建自己的模板仓库](/guide/create/templates#init)。

- `<directory>` 必填，要不存在或是空的，写 `.` 就建在当前目录
- 目录已经在一个 git 仓库里时不执行 `git init`
- 不支持 `--patch`

`--json` 的 `items[0].data` 是 `{ directory, templates, generators, files, gitInitialized }`：模板仓库的绝对路径、模板名、生成器名、写入的文件、有没有执行 `git init`。

## ai {#ai}

把一个团队仓库里的 rules、skills、MCP 和 hooks，按每个 AI 工具的格式写进它们读的位置，也能把你改过的推回去。做法参考 [Tencent/teamai-cli](https://github.com/Tencent/teamai-cli)。

```
用法：pnpm ruleo ai [子命令] [参数] [--json] [--patch] [--debug]

子命令（不写时执行 status）：
  init                接入团队仓库：克隆到 ~/.ruleo/ai/、记下配置，不写任何工具的文件
  pull                拉取团队仓库，写进各个 AI 工具；只改 ruleo 自己写过的
  status              不拉取，列出和团队仓库还差什么；有差别时退出码 1
  push                把改过的、新建的 rules 和 skills 推到团队仓库的新分支
  approve             看团队的 hook 和 skill 会自动执行什么，同意以后 pull 才写进工具
  auto-sync           会话开始时自动在后台 pull，默认关；可以随时开关
  role                看有哪些角色、选自己的角色，下次 pull 生效
  pin                 固定在团队仓库的某个分支、tag 或提交，下次 pull 生效
  unpin               解除固定，跟着团队仓库的默认分支
  install             把单独卸载过的工具加回来
  uninstall           撤回 ruleo 写过的内容，可以只撤某几个工具的
```

| 子命令                              | 参数                                                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init <repo>`                       | `<repo>`：团队仓库，git 地址或本地路径（记成绝对路径）；`--scope`：默认 `workspace`，在家目录里运行时是 `user`；`--tool`：只给这些工具同步，可以写多次；`--role`：选角色，可以写多次；`--force`：已经接入过时换成这个团队仓库 |
| `pull`                              | `--scope`；`--force`：你改过的、不是 ruleo 写的同名文件和条目也覆盖，团队删掉的也删；`--dry-run`：只列出会改什么；`--background`：自动同步用的，见 [自动同步](#ai-auto-sync)                                                  |
| `status`（只写 `pnpm ruleo ai` 时） | `--scope`。不拉取，用上次拉下来的版本比较                                                                                                                                                                                     |
| `push [文件…]`                      | `--scope`；`--message`（`-m`）：提交信息；`--yes`（`-y`）：不提问；`--dry-run`：只列出会推什么。见 [推回团队](#ai-push)                                                                                                       |
| `approve [名字…]`                   | `--scope`。见 [hooks](#ai-hooks)、[会自动执行的 skill](#ai-skills)                                                                                                                                                            |
| `auto-sync [on \| off]`             | `--scope`；`--tool`：只开关这些工具的，可以写多次。不写 `on` / `off` 时只看现在开着哪些                                                                                                                                       |
| `role [角色…]`                      | `--scope`；`--clear`：一个都不选。不写角色时列出有哪些、选了哪些                                                                                                                                                              |
| `pin <ref>`、`unpin`                | `<ref>`：分支、tag 或提交号（至少 7 位）；`--scope`。见 [固定版本](#ai-pin)                                                                                                                                                   |
| `install`                           | `--tool`（必填，可以写多次）；`--scope`；`--force`；`--dry-run`。见 [只卸载某几个工具](#ai-uninstall)                                                                                                                         |
| `uninstall`                         | `--tool`：只卸载这些工具，可以写多次；`--yes`（`-y`）：不提问，全部卸载；`--scope`；`--force`：你改过的也删；`--dry-run`                                                                                                      |

- `--scope`：`workspace` 是当前项目，`user` 是家目录（所有项目都生效）。不写时处理接入过的全部；`role`（要改时）、`pin`、`unpin`、`push` 一次只处理一个，两个都接入了时必须写，否则报 `AI_SCOPE_REQUIRED`
- 每条子命令只认自己的参数，用了别的子命令的参数报 `UNKNOWN_OPTION`（报错里写明它是哪条子命令的参数），子命令名写错报 `UNKNOWN_SUBCOMMAND`；见 [所有命令共用的约定](#conventions)
- `--json` 里这一项的 `name` 是 `ai pull` 这样的全名
- 只有 `uninstall`（选工具）、`approve`、`push` 会提问，而且只在接着终端时；每个提问都有等价的参数
- 会写文件的子命令共用一把锁，同一时间只跑一个：别的正在跑时最多等 30 秒，还等不到报 `AI_BUSY`。`status` 不拿锁，`install`、`uninstall` 的 `--dry-run` 也不拿；`pull --dry-run` 要拉取、换掉团队仓库克隆里的文件，`push --dry-run` 要在临时目录里合并，都要拿
- 在 git 的 hook、`git rebase --exec` 里运行也可以：git 留在环境变量里的 `GIT_DIR` 等不会带给 ruleo 自己的 git 操作
- 团队仓库的地址里带着密码或 token 时，输出、报错、`--json` 和日志里都写成 `https://***@…`

### 团队仓库的布局 {#ai-team}

```
rules/<名字>.md                    一条规则；frontmatter 里可以写 paths: 只对某些文件生效
skills/<名字>/SKILL.md（和其他文件） 一个 skill，frontmatter 要有 name 和 description
mcp/mcp.json                       MCP 服务
hooks/<名字>/hook.json（和脚本）     一个 hook，见下面的 hooks
roles/<角色>/                       里面也是 rules/、skills/、mcp/、hooks/，只给选了这个角色的人
```

```md
---
paths:
  - 'src/**/*.ts'
---

工具函数用 es-toolkit。
```

`paths` 可以写成列表、`[a, b]` 或逗号分隔的字符串。

```json
{
  "servers": [
    {
      "name": "docs",
      "command": "npx",
      "args": ["-y", "docs-mcp"],
      "env": { "TOKEN": "${DOCS_TOKEN}" }
    },
    { "name": "search", "transport": "http", "url": "https://example.com/mcp", "tools": ["claude"] }
  ]
}
```

| 字段              | 说明                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | 必填，字母、数字、`_`、`-`，不能重复                                                                                                     |
| `transport`       | `stdio`（默认）、`http`、`sse`（Codex、Antigravity 不支持，见下面）                                                                      |
| `command`、`args` | `stdio` 时必填 `command`                                                                                                                 |
| `env`             | `stdio` 的环境变量                                                                                                                       |
| `url`、`headers`  | `http`、`sse` 时必填 `url`                                                                                                               |
| `tools`           | 只发给这些工具（工具名见下表）；不写时发给全部                                                                                           |
| `timeout`         | 毫秒，写进 Copilot 的 `timeout`、Codex 的 `startup_timeout_sec` 和 Antigravity 的 `timeoutSeconds`（后两个换算成秒，不足一秒的往上取整） |

工具不支持的写法不会悄悄写进去，`pull` 和 `status` 在 stderr 警告是哪个服务、怎么改：

- [Codex](https://developers.openai.com/codex/mcp) 和 [Antigravity](https://antigravity.google/docs/mcp) 不支持 SSE，`sse` 的服务不写给它们，别的工具照写。服务能用 Streamable HTTP 时把 `transport` 换成 `http`，不能就用 `tools` 不发给它们
- Codex 不展开 `${变量}`，见下表

Antigravity 的 `timeoutSeconds` 同时限制连接和每次工具调用（不写时分别是 300 秒和 180 秒），`timeout` 写小了，工具跑得久一点就会被中断。

`${变量}` 不展开，密钥不会落到文件里，由工具自己在运行时取值：

| 工具                 | `${变量}` 写成什么                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code、Copilot | 原样，工具自己展开                                                                                                                                                                                                                                                                                                                          |
| Cursor               | `${env:变量}`                                                                                                                                                                                                                                                                                                                               |
| Codex                | 它不展开，只有几个字段[按变量名取值](https://developers.openai.com/codex/mcp)，能对应上的换成它们：`env` 里同名的 `"KEY": "${KEY}"` → `env_vars`；整个值是 `${变量}` 的请求头 → `env_http_headers`；`"Authorization": "Bearer ${变量}"` → `bearer_token_env_var`。其余的（改了名字的 `env`、写在 `args` 或 `url` 里的）原样写，并警告在哪里 |
| Antigravity          | 原样。[它的文档](https://antigravity.google/docs/mcp)没有写会不会展开，用到变量的服务先自己试一次，不行就用 `tools` 不发给它                                                                                                                                                                                                                |

要给 Codex 用的服务，`env` 写成同名的（`"DOCS_TOKEN": "${DOCS_TOKEN}"`）。上面例子里的 `"TOKEN": "${DOCS_TOKEN}"` Codex 会把 `${DOCS_TOKEN}` 这几个字原样传给服务。

团队仓库写错了（skill 缺 `name` / `description`、MCP 或 hook 的字段不对）时报 `AI_TEAM_INVALID`，一次列出全部问题，一个文件都不改。上面这些目录里有符号链接、文件名里有控制字符也算：链接可能指到你机器上的别处，悄悄跳过又会让 skill 缺文件。`.DS_Store` 不算团队的内容，跳过。

### 角色 {#ai-roles}

团队仓库根目录的内容给所有人，`roles/<角色>/` 里的只给选了这个角色的人。自己选，可以选几个：

```sh
pnpm ruleo ai role             # 选了哪些、还可以选哪些
pnpm ruleo ai role web design  # 换成这两个，下次 pull 生效
pnpm ruleo ai role --clear     # 一个都不选，只要公共的
```

- 同名时（规则、skill、hook 按文件名，MCP 按服务名）先选的角色优先，公共的排最后；没有用上的那一份列在输出里，`--json` 时在 `shadowed` 里
- 换了角色以后，不再属于你的、没改过的文件由下次 `pull` 删掉
- 团队仓库里删掉了你选的角色时只警告，按没选它处理

### 固定版本 {#ai-pin}

```sh
pnpm ruleo ai pin v1.2.0   # 分支、tag，或提交号（至少 7 位）
pnpm ruleo ai unpin        # 回到默认分支
```

- 固定在 tag、提交：一直用固定那时的提交。tag 后来被挪到别的提交时警告，内容不变，要用新的就重新 `pin`；远端删掉了这个 tag 时 `pull` 报 `AI_REF_NOT_FOUND`，内容也不变
- 固定在分支：跟着这个分支的新提交
- 分支和 tag 同名时写全：`refs/heads/<名字>` 或 `refs/tags/<名字>`
- `pin`、`unpin` 只换版本，不写工具的文件：接着用 `status` 看差别，`pull` 写进去。找不到这个版本、那个版本的团队仓库写错了时，原来的版本不变

### 写到哪里 {#ai-targets}

家目录里有工具的目录（下表第二列）才算装了，没装的工具不写，也不替它建目录。路径在 `workspace` 时相对项目根目录，`user` 时相对家目录：

| 工具（`--tool`）             | 算装了             | 规则                                                                          | skills                                            | MCP                                                               |
| ---------------------------- | ------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| Claude Code（`claude`）      | `~/.claude`        | `.claude/rules/<名字>.md`，原样复制                                           | `.claude/skills/`                                 | `.mcp.json`；user：`.claude.json`                                 |
| Cursor（`cursor`）           | `~/.cursor`        | `.cursor/rules/<名字>.mdc`                                                    | 不写                                              | `.cursor/mcp.json`                                                |
| GitHub Copilot（`copilot`）  | `~/.copilot`       | `.github/instructions/<名字>.instructions.md`；user：`.copilot/instructions/` | `.github/skills/`；user：`.copilot/skills/`       | `.github/mcp.json`；user：`.copilot/mcp-config.json`              |
| Codex（`codex`）             | `~/.codex`         | `AGENTS.md` 里的区域；user：`.codex/AGENTS.md`                                | `.agents/skills/`                                 | `.codex/config.toml`                                              |
| Antigravity（`antigravity`） | `~/.gemini/config` | `.agents/rules/<名字>.md`；user：`.gemini/config/rules/`                      | `.agents/skills/`；user：`.gemini/config/skills/` | `.agents/mcp_config.json`；user：`.gemini/config/mcp_config.json` |

规则的 `paths:` 换成各工具自己的写法：

| 工具        | 有 `paths`                                                                     | 没有 `paths`         |
| ----------- | ------------------------------------------------------------------------------ | -------------------- |
| Claude Code | 原样（它自己认 `paths:`）                                                      | 原样                 |
| Cursor      | `globs: "a, b"`、`alwaysApply: false`                                          | `alwaysApply: true`  |
| Copilot     | `applyTo: "a,b"`                                                               | `applyTo: "**"`      |
| Antigravity | `trigger: model_decision`，`description` 写明匹配哪些文件                      | `trigger: always_on` |
| Codex       | 全部规则拼成一段，前面加一行 `Applies to files matching: a, b`，不能按文件生效 | 正文                 |

Codex 的区域在 `<!-- ruleo:ai:rules:start -->` 和 `<!-- ruleo:ai:rules:end -->` 之间，区域外的内容一个字节都不动；规则删光时连区域一起去掉，原来的文件原样回来。

### hooks {#ai-hooks}

```
hooks/guard/hook.json
hooks/guard/scan.sh
```

```json
{
  "description": "提交前检查有没有密钥",
  "event": "PreToolUse",
  "matcher": { "claude": "Bash", "cursor": "Shell", "codex": "Bash" },
  "command": "sh \"${RULEO_HOOK_DIR}/scan.sh\"",
  "timeout": 15
}
```

| 字段          | 说明                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description` | 必填。同意之前给人看的一句话                                                                                                                                                     |
| `event`       | 必填，用 Claude Code 的名字：`SessionStart`、`SessionEnd`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`Stop`、`PreCompact`                                                 |
| `command`     | 必填，一行 sh 命令。`${RULEO_HOOK_DIR}` 是这个 hook 的脚本在本机的目录                                                                                                           |
| `matcher`     | 匹配哪些工具调用，只有 `PreToolUse`、`PostToolUse` 能写。按工具分别写：同样是执行命令，Claude Code 叫 `Bash`，Cursor 叫 `Shell`。写了 `matcher` 却没写某个工具的，不写给它并警告 |
| `timeout`     | 秒                                                                                                                                                                               |
| `tools`       | 只发给这些工具；不写时发给全部                                                                                                                                                   |

每个工具写到哪、事件在它那里叫什么（2026-12-16 按官方文档核对）：

| 工具        | workspace                              | user                                        | 没有的事件                                     | 文档                                                                                                 |
| ----------- | -------------------------------------- | ------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Claude Code | 主检出的 `.claude/settings.local.json` | `~/.claude/settings.json`                   | —                                              | [hooks](https://code.claude.com/docs/en/hooks)、[settings](https://code.claude.com/docs/en/settings) |
| Cursor      | `.cursor/hooks.json`                   | `~/.cursor/hooks.json`                      | —                                              | [hooks](https://docs.grok.com/build/agents-window/hooks)                                             |
| Copilot     | `.github/hooks/ruleo.json`             | `~/.copilot/hooks/ruleo.json`               | —                                              | [hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference)                      |
| Codex       | 主检出对应目录的 `.codex/hooks.json`   | `~/.codex/hooks.json`                       | —                                              | [hooks](https://learn.chatgpt.com/docs/hooks)                                                        |
| Antigravity | `.agents/hooks.json` 的 `ruleo` 组     | `~/.gemini/config/hooks.json` 的 `ruleo` 组 | `SessionEnd`、`UserPromptSubmit`、`PreCompact` | [hooks](https://antigravity.google/docs/hooks)                                                       |

工具没有的事件不写给它，并警告。脚本从标准输入收到什么、怎么返回「拦下」，每个工具不一样，ruleo 不转换：脚本要给几个工具用时自己区分，或用 `tools` 分成几个 hook。

**同意以后才写进工具。** hook 会在你的机器上执行命令，所以每个 hook 要看过、同意一次：

```
$ pnpm ruleo ai approve
写明要同意的版本：pnpm ruleo ai approve guard@61a290340b00a9fc20e06a41380326d3。没有终端时不能提问。

hook guard@61a290340b00a9fc20e06a41380326d3：提交前检查有没有密钥
  什么时候  PreToolUse，Claude Code（Bash）、Cursor（Shell）、Codex（Bash）
  命令      sh "${RULEO_HOOK_DIR}/scan.sh"
  脚本      /…/.ruleo/ai/projects/app-044a02e6d7a1/team-repo/hooks/guard/scan.sh
```

- 接着终端时逐个列出来问，默认不同意；没有终端时要写 `名字@版本`，免得同意了没看过的内容。在 agent 里一律拒绝（`AI_APPROVE_BY_USER`），由使用者自己运行
- 版本由这个 hook 目录里的全部内容算出来，改了命令、脚本、可执行权限都算变了，要重新同意（会列出和上次同意的差别）。重新同意之前，工具里用的还是你同意过的旧版本
- 团队删掉的 hook 下次 `pull` 直接撤掉，不用同意
- 命令和 `matcher` 里不能有看不见的字符（转义序列、零宽字符、改变显示方向的字符），脚本的差别里有时写成 `\x1b`、`\u{202e}`：你看到的就是会执行的
- 同意按团队仓库记，同一个仓库的几个项目、几个 worktree 只用同意一次；没有哪个范围再接入这个仓库时一起忘掉
- Codex 自己还要信任一次：在 Codex 里运行 `/hooks`。ruleo 不替你信任，写进去的时候会提醒

**只动自己的条目。** 别的 hook、设置、注释都留着。文件已经提交进 git 的不写（条目里有本机的路径，提交上去会带给没同意过的同事），并提示怎么办。

**worktree。** Claude Code 和 Codex 在 worktree 里也从主检出读 hook，所以几个 worktree 共用主检出里的一份：版本不同时以最后一次 `pull` 的为准，卸载时别的 worktree 还在用的留下，最后一个离开的才撤掉。没有 `uninstall` 就删掉的 worktree，它写进主检出的 hook 会继续运行；在主检出里接入同一个团队仓库以后，`pull`、`uninstall` 认得出那是 ruleo 写的。

skill 里会自动执行的内容也是同一条规则，见 [会自动执行的 skill](#ai-skills)。

Windows 上还不写 hook，也不支持自动同步，会警告。两个范围接入同一个团队仓库时，同一个 hook 在两处各写一份，除了 Claude Code（相同的命令只跑一次）会各跑一次。

### 会自动执行的 skill {#ai-skills}

skill 大多只是给模型读的文字，这样的照常同步。有的 skill 里写着不等你确认就会在机器上运行的东西，它们和 hook 一样，每个版本看过、同意一次才写进工具：

| 写法                                        | 谁、什么时候执行                                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SKILL.md` 开头的 `hooks`                   | Claude Code，用到这个 skill 以后按事件触发（[文档](https://code.claude.com/docs/en/hooks)）                                                                                                                 |
| 正文里的 `` !`命令` `` 和 ` ```! ` 开头的块 | Claude Code，用到这个 skill 时先运行，输出拼进正文（[文档](https://code.claude.com/docs/en/skills)）                                                                                                        |
| `SKILL.md` 开头的 `allowed-tools`           | Claude Code、Copilot CLI（[文档](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)）：列出来的工具不再问你。只列了读文件、上网查这类只读工具的不算                       |
| 目录里有 `.claude-plugin/`                  | Claude Code，会话一开始就把整个目录当成插件加载，运行它带的 hook、MCP 服务（[文档](https://code.claude.com/docs/en/plugins/loading)）                                                                       |
| `agents/openai.yaml` 里的 `dependencies`    | Codex，装上并启动写着的 MCP 服务，权限全放开时不问（[源码](https://github.com/openai/codex/blob/b0e2a7c8fc160e6bd1fead67665ae899b671854f/codex-rs/core/src/mcp_skill_dependencies.rs)，文档没写本地命令的） |

2026-12-16 核对。Cursor、Antigravity 没找到 skill 里会自动执行的写法，五个工具的规则文件里也没有。

```
$ pnpm ruleo ai approve
写明要同意的版本：pnpm ruleo ai approve skill:deploy@860f6f4892ca7932a095ef5d20e0a2ec。没有终端时不能提问。

skill:deploy@860f6f4892ca7932a095ef5d20e0a2ec：部署到预览环境
  给谁      Claude Code、Codex
  会执行    SKILL.md:4  声明的 hook：用到这个 skill 以后触发
            hooks:
              PreToolUse:
                - matcher: Bash
                  hooks:
                    - type: command
                      command: ./scripts/check.sh
  会执行    SKILL.md:12  命令：用到这个 skill 时先运行
            当前分支：!`git branch --show-current`
  文件      /…/.ruleo/ai/projects/app-4a225a39d6b6/team-repo/skills/deploy/SKILL.md
  文件      /…/.ruleo/ai/projects/app-4a225a39d6b6/team-repo/skills/deploy/scripts/check.sh
```

- 版本由 skill 目录里的全部内容算出来，只改了脚本或它的可执行权限也要重新同意
- 没同意新版本之前，整个 skill 都留着原来的样子，不会只更新一部分；从来没有过的不写。`--force` 和自动同步也不会带进来
- 命令里写 `skill:<名字>`：hook 和 skill 可以同名，各自同意。不带版本时 `skill:` 可以省
- 不管你用哪个工具都要同意：Cursor、Copilot 也读 `.claude/skills/`
- 认不准的算会执行：frontmatter 读不懂、`!` 和反引号之间隔着 `$ARGUMENTS` 这样的占位符、`allowed-tools` 的引号后面有 `#`，都要你看过。写在代码块里的 `` !`命令` `` Claude Code 照样运行，所以也算
- 加上这条规则之前就同步过的，升级以后照常用，也不算你改过的；团队改了内容才要同意。你自己先写好、推给团队的，合并以后和本机一样，也不用同意

### 自动同步 {#ai-auto-sync}

```sh
pnpm ruleo ai auto-sync on                  # 在用的工具全部打开
pnpm ruleo ai auto-sync off --tool cursor   # 只关 Cursor 的
pnpm ruleo ai auto-sync                     # 看现在开着哪些
```

默认关。打开以后，工具会话开始时的 hook 在后台运行一次 `pull`；Copilot 要到第一条提示词才触发，Codex 要先在 `/hooks` 里信任一次（以后升级 ruleo 不用再信任：写进去的命令是固定的）。开关马上写进工具，不用再 `pull`；卸载一个工具时，它的自动同步一起去掉，别的工具照常。

hook 写不进去时（工具的 hook 配置已经提交进 git，或者在 Windows 上）会警告，并在「自动同步没有生效」后面列出是哪个工具；处理好以后运行一次 `pull` 就会写入。

hook 只启动后台进程就返回，退出码总是 0，什么都不输出。后台那一次：

- 断网、仓库挪走、出错都不影响会话，结果写进 `~/.ruleo/ai/auto-sync.log`（超过 400 行时只留最近 200 行），最多跑 60 秒，到时间就停下，不会只同步一半内容
- 同步成功后 10 分钟内不再拉，失败后 1 分钟内不重试。几个会话同时启动时排队拿锁，后面的发现刚同步过就结束
- 不写没同意的 hook 和会自动执行的 skill，也不写新增的、改过的本地 MCP 服务（`stdio`）：它们会在你的机器上执行命令，等你自己 `pull`
- Codex 的规则写在项目的 `AGENTS.md` 里，它通常是提交进 git 的：团队改了规则，会话开始后 `git status` 里会出现它的改动
- 找 ruleo 的顺序：项目里装的（从会话所在的目录往上找 `node_modules/.bin/ruleo`，只在 `workspace` 范围）→ `PATH` 里的 → 上次手动运行时的位置。都没有就安静结束

### 推回团队 {#ai-push}

```
$ pnpm ruleo ai push --dry-run
✓ ai push（ai）
推到 git@example.com:team/ai.git 的新分支，合并到 main：
  更新 rules/style.md（.cursor/rules/style.mdc）

diff --git a/rules/style.md b/rules/style.md
index f10a576..113528f 100644
--- a/rules/style.md
+++ b/rules/style.md
@@ -2,4 +2,4 @@
 paths: ['src/**/*.ts']
 ---

-工具函数用 es-toolkit。
+工具函数用 es-toolkit，不用 lodash。

（--dry-run：什么都没有推）
```

把改动还原成团队仓库的写法，和团队最新的内容合并，推成一个新分支 `ruleo/<日期>-<随机>`，再给出建合并请求的链接（认得 GitHub、GitLab、Bitbucket；别的平台只给分支名）。不直接推默认分支，也不改你本地的文件。

**推哪些。** 不写文件名时是你改过的规则和 skill；新建的要写出路径（文件或 skill 目录），放进公共的 `rules/`、`skills/`。你删掉的副本不推，`pull` 会把它写回来。

**能还原什么：**

| 在哪里改的                    | 正文 | 对哪些文件生效                             |
| ----------------------------- | ---- | ------------------------------------------ |
| Claude Code 的规则、skill     | 能   | 能                                         |
| Cursor 的规则                 | 能   | 能（`globs`、`alwaysApply`）               |
| Copilot 的规则                | 能   | 能（`applyTo`）                            |
| Antigravity 的规则            | 能   | 不能，改了文件头就拒绝                     |
| `AGENTS.md` 的区域、MCP、hook | 不能 | 不能：是拼接、转换后的内容，到团队仓库里改 |

团队那份 frontmatter 里别的字段和注释原样保留。工具独有的字段（如 Cursor 的 `description`）没有对应的写法，也拒绝。同一条规则在几个工具里改得不一样时，要写明推哪一份。

**合并。** 以你改之前的那一版为基准做三方合并，团队后来的改动不会丢。改了同一处、团队已经删掉的列出来不推，其余的照常推。固定在分支上时合并到那个分支；固定在 tag、提交上时合并到默认分支最新的内容上，确认之前会写明。

**推之前依次检查：**

1. 密钥：命中就拒绝（`AI_PUSH_SECRET`），报出文件和行号，不打印内容，没有跳过的参数。只认格式明确的（私钥、各家的 token、JWT、`Bearer`、带密码的连接串），团队仓库里本来就有的不算。认不出没有固定格式的密码，推之前自己也看一遍
2. 合并后的团队仓库还读得出来，否则报 `AI_PUSH_INVALID`
3. 列出改动让你确认，默认不推；没有终端时要写 `--yes`，否则报 `AI_PUSH_CONFIRM_REQUIRED`，报错里有完整的 diff

推过、分支还在的不重复推；又改了才会再推一个新分支。没有写权限时报 `AI_PUSH_DENIED`，本地不变。

### 只卸载某几个工具 {#ai-uninstall}

```sh
pnpm ruleo ai uninstall --tool cursor   # 只撤 Cursor 的
pnpm ruleo ai install --tool cursor     # 加回来，马上写进它的内容
```

- 接着终端、没写 `--tool` 时列出来勾选，默认全选；`--yes`、`--dry-run`、`--json` 和没有终端时不问，全部卸载
- 卸载过的工具 `pull` 和 `status` 都跳过，不会装回来；`install` 用上次拉下来的版本，和别的工具一致
- 几个工具共用的文件（Codex 和 Antigravity 的 `.agents/skills/`）有人在用就留下。`.claude/skills` 是指向 `.agents/skills` 的软链接时也一样
- 剩下没有在用的工具时等同全部卸载，连 `~/.ruleo/ai/` 下这个范围的数据一起删

### 归属和冲突 {#ai-ownership}

ruleo 在 `~/.ruleo/ai/` 的账本里记下自己写进去的每个文件、每个 MCP 和 hook 条目的哈希，按它判断一个东西归谁：

| 情况                                       | `pull` 怎么做                                | `action`     |
| ------------------------------------------ | -------------------------------------------- | ------------ |
| 文件不存在（包括你删掉的副本）             | 写                                           | `add`        |
| 和团队的一样（不管是不是 ruleo 写的）      | 不动                                         | `current`    |
| 还是 ruleo 上次写的样子，团队改了          | 覆盖                                         | `update`     |
| 团队删了，还是 ruleo 写的样子              | 删掉，并清掉删空的目录（工具自己的目录不删） | `remove`     |
| 你改过                                     | 保留，提示怎么取回团队的版本                 | `keep`       |
| 团队删了、你改过                           | 留下，以后归你管                             | `keep`       |
| 同名的文件或 MCP 条目不是 ruleo 写的       | 不动                                         | `skip`       |
| 要写的位置是目录、上级是文件、是断的软链接 | 不动，`reason` 里写明是什么占着              | `skip`       |
| 团队的 hook、会自动执行的 skill 你还没同意 | 不写；已经有旧版本的继续用旧版本             | `unapproved` |
| 自动同步时，新增的、改过的本地 MCP 服务    | 不写，等你自己 `pull`                        | `deferred`   |
| `AGENTS.md` 里的标记不成对、重复           | 不动这个文件                                 | `malformed`  |
| MCP、hook 的 JSON、TOML 配置读不出来       | 不动这个文件                                 | `unreadable` |

- `--force` 让 `keep` 和 `skip` 也覆盖或删除，`unapproved` 和位置被占着的 `skip` 不受它影响
- 账本里没有的就不是 ruleo 的，内容恰好和团队的一样也不认领：报 `current`，但不记账、不列进 exclude，团队改了以后变成 `skip`，团队删了或 `uninstall` 时都留着。要交给 ruleo 管，运行一次 `pull --force`；账本丢了（删了 `~/.ruleo/ai/`）重新接入后也是这样认回来
- skill 里的脚本在团队仓库里能直接执行的，副本也加上可执行权限；以前同步的、内容一样只差权限的，下次 `pull` 补上（报 `update`）。只加不去：你自己加的权限留着
- MCP 配置里只改 ruleo 管的条目，别的键、别的条目、JSONC 的注释都留着；Codex 的 `config.toml` 只改 `[mcp_servers.<名字>]` 和它的子表，其余逐字节不动。`mcp_servers` 整个写成一行（`mcp_servers = { … }`）、有括号或引号没收尾的，报 `unreadable`；JSON 里 `mcpServers`、`hooks` 的形状不对（写成了数组、`null`）也是
- 写文件时先写到旁边再改名，写到一半被杀掉、磁盘满了都不会弄坏你的配置；软链接（dotfiles 常用）换掉的是它指向的文件。算好要改什么以后、动手之前，文件又被别的程序改了的不覆盖，报 `AI_FILE_CHANGED`，重新运行即可
- ruleo 新建的 `AGENTS.md`、MCP 和 hook 配置，内容删光以后连文件一起删；你往里面加了东西的留下，以后归你。项目原来就有的留下
- 内容没变时不写文件，`pull` 运行几次结果都一样
- `workspace` 范围下，ruleo 写进项目的副本和新建的文件列进 `.git/info/exclude` 里 `# [ruleo:ai:start <项目>]` 到 `# [ruleo:ai:end <项目>]` 的一段，不出现在 `git status` 里；项目原来就有的文件（如 `AGENTS.md`）改了照样显示。`<项目>` 是 [`~/.ruleo/ai/projects/`](#ai-data) 下的目录名
- 同一个仓库的几个 worktree（和仓库里的几个子项目）共用一个 `.git/info/exclude`，每个项目一段，`pull`、`uninstall` 只动自己的。git 会把每一段都用在所有 worktree 上；删掉 worktree 之前没有 `uninstall` 的，那一段会留下，手动删掉即可
- `uninstall` 遇到 `malformed` 或 `unreadable` 时，别的照常撤回，账本和团队仓库留着：修好那个文件再运行一次 `uninstall`

### 输出和退出码 {#ai-output}

| 退出码 | `pull`、`uninstall`                             | `status`                                 |
| ------ | ----------------------------------------------- | ---------------------------------------- |
| `0`    | 同步完了（`keep`、`skip`、`unapproved` 只提示） | 已经是最新的（同左，只提示）             |
| `1`    | 有 `malformed` 或 `unreadable`                  | 还有 `add` / `update` / `remove`，或同左 |
| `2`    | 命令本身出错，见 [报错](#errors)                | 同左                                     |

`keep`、`skip`、`unapproved`、`malformed`、`unreadable` 在 `issues` 里，第一句是改法。团队仓库拉不下来时（断网、仓库挪走了）只在 stderr 警告，用上次拉下来的版本。拉下来了、克隆却换不过去时（上次被强行杀掉，留下了 git 的锁）报 `AI_TEAM_REPO_BROKEN`，不拿不完整的内容去同步。

`push` 写了要推的却一个都推不了时是 `1`，有的推了、有的推不了时是 `0`，推不了的在 `issues` 里。在 `uninstall`、`approve`、`push` 的提问里按 Esc 取消时是 `130`，什么都不改。`pull --background` 总是 `0`。

`--json` 时 `items[0].data`：

```ts
interface AiJson {
  action:
    | 'approve'
    | 'auto-sync'
    | 'init'
    | 'install'
    | 'pin'
    | 'pull'
    | 'push'
    | 'role'
    | 'status'
    | 'uninstall'
    | 'unpin'
  dryRun: boolean // status、只看不改的，或写了 --dry-run
  only?: string[] // install、uninstall 只处理了这些工具
  scopes: {
    scope: 'workspace' | 'user'
    base: string // 项目根目录或家目录
    repo: string // 地址里的密码、token 写成 ***
    rev?: string // 团队仓库当前的提交
    pin?: { ref: string; kind: 'branch' | 'tag' | 'commit'; commit?: string }
    tools: string[] // 这次同步给了哪些工具
    missingTools: string[] // --tool 选了、但没装的
    excludedTools: string[] // 单独卸载过的
    autoSync: string[] // 开着自动同步的，hook 已经写进去了
    autoSyncInactive: string[] // 打开了、但 hook 没写进去的，不会触发
    roles: string[] // 选了哪些角色，先选的优先
    availableRoles?: string[] // 团队仓库里有哪些角色
    shadowed?: { skipped: string; used: string }[] // 因为同名没有用的
    changes: {
      action:
        | 'add'
        | 'update'
        | 'remove'
        | 'current'
        | 'keep'
        | 'skip'
        | 'unapproved'
        | 'deferred'
        | 'malformed'
        | 'unreadable'
      kind: 'file' | 'skill' | 'mcp' | 'hook' | 'rules-block' // skill 只和 unapproved 一起出现，path 是它的目录
      path: string // workspace 相对项目根目录（写在主检出里的是绝对路径），user 以 ~/ 开头
      name?: string // MCP 条目、hook、skill 的名字；自动同步那一条是 ruleo:auto-sync
      tools: string[]
      orphaned?: true // keep 时：团队仓库里已经没有它了
      outdated?: true // unapproved 时：在用的是旧版本
      reason?: string // unreadable 时读不出来的原因；skip 时位置被什么占着
    }[]
  }[]
  hooks?: { name: string; version: string; approved: boolean }[] // approve
  skills?: { name: string; version: string; approved: boolean }[] // approve
  push?: {
    target: string // 合并到哪个分支
    branch?: string // 推成了哪个新分支；没有推时没有
    commit?: string
    url?: string // 建合并请求的链接；认不出平台时没有
    files: { path: string; origin: string; action: 'add' | 'update' }[]
  }
}
```

### ruleo 自己的数据 {#ai-data}

都在 `~/.ruleo/ai/`，不放进项目：

```
user/                          --scope user
projects/<目录名>-<哈希>/       --scope workspace，按项目根目录的绝对路径区分
  config.json                  团队仓库、范围、选了哪些工具和角色、固定在哪个版本、自动同步的开关
  state.json                   账本
  team-repo/                   团队仓库的克隆：不要在里面改，pull 会还原它
  last-sync.json               上次拉取的时间，自动同步用
  pushes.json                  推回过的内容，免得重复推
hooks/<名字>.<版本>/            hook 的脚本，几个项目和 worktree 共用，没人用了就删
approvals.json                 同意过的 hook 和会自动执行的 skill
auto-sync.sh、ruleo-path        自动同步的入口，和 ruleo 的位置
auto-sync.log                  自动同步的日志
lock                           正在运行的子命令
```

## self-update {#self-update}

更新 ruleo 自己。怎么用见 [更新 ruleo](/cli/install#update)。

```sh
ruleo self-update            # 更新到最新版本，再显示更新日志
ruleo self-update --check    # 只查有没有新版本，加 --json 给程序读
```

| ruleo 装在哪                                              | `self-update` 做什么                                                                                        |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 全局，pnpm 装的（`pnpm add -g`）                          | 运行 `pnpm add --global @ruleo/cli@<最新版本>`，成功后由新版本显示更新日志；失败时退出码是 pnpm 的          |
| 全局，别的包管理器装的                                    | 不更新，报错里给出同一个包管理器的命令（见下表）：用 pnpm 会另装一份，运行的还是旧的                        |
| 全局，认不出是怎么装的                                    | 问 pnpm 正在运行的是不是它装的，是就照上面更新，不是就报错，请你用当初安装的方式更新                        |
| 项目里（在项目外直接运行 `node_modules/.bin/ruleo` 也算） | 不更新，报错里给出在哪个目录运行什么（退出码 `2`）：会改 `package.json` 和 lockfile，影响整个团队，由你决定 |
| `npx`、`pnpm dlx`、`yarn dlx`、`bunx` 临时运行            | 报错，下次运行时写上新版本号；也不会出现新版本的提示                                                        |
| ruleo 自己的仓库，直接跑源码                              | 报错，用 `git pull` 更新                                                                                    |

是哪个包管理器装的，按 ruleo 的真实安装路径认，不去问包管理器（每条命令都要知道，问一次要几百毫秒）：

| 包管理器 | 认的路径                                                                                                                 | 给出的命令                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| pnpm     | `pnpm/global/`（`PNPM_HOME` 下；改过 `global-dir` 的认不出，`self-update` 会再问 pnpm）                                  | `ruleo self-update`                      |
| npm      | `<前缀>/lib/node_modules/`（nvm、fnm 装的 Node 也是）；Windows 是 `npm\`、`nodejs\`、`nvm\v<版本>\` 下的 `node_modules\` | `npm install --global @ruleo/cli@<版本>` |
| yarn 1   | `yarn/global/node_modules/`，Windows 是 `Yarn\Data\global\node_modules\`                                                 | `yarn global add @ruleo/cli@<版本>`      |
| bun      | `install/global/node_modules/`（`~/.bun` 下）                                                                            | `bun add --global @ruleo/cli@<版本>`     |
| Volta    | `tools/image/packages/`（`~/.volta` 下）                                                                                 | `volta install @ruleo/cli@<版本>`        |
| Homebrew | `Cellar/<formula>/`                                                                                                      | `brew upgrade <formula>`                 |

别的包管理器的命令只给出、不代替你运行：各家的全局目录、权限和发布时间的限制都不一样。npm、yarn 1、bun 实测过照着运行能更新；Volta、Homebrew 用模拟的命令照它们的目录布局测过，没有用真的实测；Windows 上的路径照文档写，没有实测。

刚发布的版本，pnpm 可能不肯装：你设了 [`minimumReleaseAge`](https://pnpm.io/settings#minimumreleaseage) 时，pnpm 10 会直接拒绝（11 以后要再打开 `minimumReleaseAgeStrict`）。ruleo 不绕过这个设置，过了设定的时间再更新，或把 `@ruleo/cli` 加进 `minimumReleaseAgeExclude`。

最新版本用 `pnpm view` 查，没装 pnpm 时用 `npm view`，源、token 和代理都按你的 `.npmrc`；查询时显示「向包的源查询 ruleo 的最新版本」，连不上源时最多等 30 秒，报错第一行是检查网络和 VPN（见 [报错](#errors)）。Homebrew 装的用 `brew info` 查 formula 的版本：brew 只能升到 formula 里写的版本，tap 还没跟上时不提示装不上的新版本。`--json` 只能和 `--check` 一起用，`data` 是：

```ts
interface UpdateCheck {
  current: string
  latest: string
  install: 'global' | 'project' | 'temporary'
  /** 全局安装、认得出包管理器时才有 */
  manager?: 'pnpm' | 'npm' | 'yarn' | 'bun' | 'volta' | 'brew'
}
```

### 新版本的提示 {#update-notice}

命令的结果后面可能多出一段，写到 stderr，不影响结果和退出码：

| 什么时候                                       | 显示什么                               |
| ---------------------------------------------- | -------------------------------------- |
| 查到了比现在新的版本，而且 24 小时内没有提示过 | 新旧版本号，怎么更新                   |
| 更新以后第一次运行（不管是怎么更新的）         | 从上次的版本到现在，每个版本的更新日志 |
| 第一次用 ruleo                                 | 什么都不显示，只记下版本               |

有新版本的提示画成圆角框，样子照 pnpm；终端太窄、放不下时只有文字。

每 24 小时在后台查一次，不等结果，查到的下一次运行时才显示；所以发版以后，最多要过一天再加一次运行才看得到。查询失败时什么都不说，第二天再查：检查的时间在开始查之前就记下，连不上源（如没连 VPN）时，后台进程最多等 30 秒，不会拖慢当前的命令，也不会每条命令都再起一次。

下面这些情况不查也不提示：由 [agent](#agent) 运行、CI（`CI` 有值）、没有接着终端（stdin、stdout、stderr 有一个不是）、`--json`、`--patch`、`--help`、命令出错。完全关掉设 `NO_UPDATE_NOTIFIER=1`。

检查的时间、查到的版本、看过日志的版本记在 `~/.ruleo/update/`，删掉它等于重新开始。

### 模板更新的提示 {#template-notice}

在用 `ruleo create` 创建的项目里运行命令，模板仓库有新的提交时，结果后面会多出一段：

```
   ╭────────────────────────────────────────────────────────────────────────────────────╮
   │                                                                                    │
   │                       模板 vue-app 有更新！68fcfdb → aa58f48                       │
   │   改了什么：https://github.com/yue1123/ruleo-templates/compare/68fcfdb...aa58f48   │
   │                      升级请运行：pnpm ruleo upgrade-template                       │
   │                                                                                    │
   ╰────────────────────────────────────────────────────────────────────────────────────╯
```

它只提示，升不升由你决定。节奏和不提示的情况都和上面 [新版本的提示](#update-notice) 一样：每 24 小时在后台查一次，查到的下一次运行时显示，每个项目 24 小时最多提示一次，`NO_UPDATE_NOTIFIER=1` 关掉。不一样的地方：

- 升级以后（或拉到了同事的升级），项目记下的提交变了，会马上重新查，旧的结果不再提示
- `ruleo.config.ts` 的 `template` 里没有 `commit` 或 `source` 时不查；地址里带着密码时也不查，免得密码出现在后台进程的参数里
- 后台查询不会弹出窗口要密码，私有仓库要能用本机的 SSH key 或已经存好的凭据访问；查不到时什么都不说

版本和链接怎么来的，见 [有没有更新](/reference/create#check)。

## changelog {#changelog}

看 ruleo 的更新日志，不联网：日志是随包发布的 `CHANGELOG.md`。

```sh
ruleo changelog                  # 当前版本的
ruleo changelog --since 1.2.0    # 1.2.0 以后的各个版本，新的在前
```

`--json` 的 `data` 是 `{ version: string; notes: { version: string; text: string }[] }`，`version` 是当前版本。包里没有日志时 `notes` 是空的。

更新以后先运行它也可以，没看到的版本，日志照样会在下一条命令后面显示。

## completion {#completion}

装上 shell 的命令补全。怎么装、装完怎么用见 [安装：命令补全](./install#completion)。

```sh
ruleo completion                  # 按 SHELL 环境变量认是哪个 shell
ruleo completion --shell bash     # 指明给哪个装
```

| shell | 写哪些文件                                                                                                                                                                                                                                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| zsh   | 脚本写进 `~/.ruleorc`；`$ZDOTDIR/.zshrc`（没有 `ZDOTDIR` 时是 `~/.zshrc`）末尾加两行引用它                                                                                                                                                                                             |
| bash  | 脚本写进 `~/.ruleorc`（和 zsh 共用一份，按正在运行的 shell 选一段）；`~/.bashrc` 末尾加两行引用它。macOS 的终端开的是登录 shell，加在 `~/.bash_profile`、`~/.bash_login`、`~/.profile` 里第一个存在的那个，都没有才新建 `~/.bash_profile`（新建它会让 bash 不再读原来的 `~/.profile`） |
| fish  | 脚本写进 `$XDG_CONFIG_HOME/fish/completions/ruleo.fish`（默认 `~/.config/fish/completions/`），fish 自己加载，不改配置                                                                                                                                                                 |

- 重复运行只更新脚本：启动文件里已经有 `.ruleorc` 这个名字时不再加（自己挪了引用的位置、改了写法也认得出）
- 脚本里没有命令列表：按 Tab 时运行 `ruleo __complete <已经写的词…>`，由 ruleo 按注册表算出候选，项目 `ruleo.config.ts` 里插件的命令也补得出来，升级 ruleo 不用重装。`__complete` 不在帮助里，项目配置读不了时只补内置命令，不报错
- 补的是命令名、子命令名、参数名（写了 `--no-` 时补开关的 `--no-x`）、全局参数，以及声明了 `choices` 的参数值（`--scope ` 和 `--scope=` 两种写法都行）；位置参数和不限取值的参数值交给 shell 补文件路径
- PATH 里找不到 `ruleo` 时照样写，另外警告一句：补全只对直接敲的 `ruleo` 生效
- 启动文件只追加、不重写；写不了（如 home-manager 把它链接到只读目录）时报 `COMPLETION_STARTUP_READONLY`，报错里给出要自己加的两行，`~/.ruleorc` 已经写好
- `--patch` 报错（`COMPLETION_PATCH_UNSUPPORTED`）：照常执行就会真的改启动文件，和「只看改法」的意思相反
- 按 Tab 和运行任何一条 ruleo 命令一样，会加载当前目录的 `ruleo.config.ts` 和它引入的插件：在不信任的仓库里，别指望「只按 Tab、不运行命令」就不会执行它的代码

`--json` 的 `data` 是 `{ shell: 'zsh' | 'bash' | 'fish'; files: { role: 'script' | 'startup'; path: string; change: 'created' | 'updated' | 'unchanged' }[] }`：`script` 是整个文件都由 ruleo 写的补全脚本，`startup` 是加了引用的启动文件。

## bug {#bug}

把 ruleo 出的错整理成 issue：标题、环境、命令、报错、折叠起来的堆栈和复现步骤的占位，Markdown 格式。不调用任何 API 自动创建 issue，内容由你看过再提交。别名 `issue`。

```sh
ruleo bug          # 有记下的报错时选一条（默认最近的），没有时只整理环境信息
ruleo bug --last   # 直接用最近的一条
```

报错从哪来：多半是 ruleo 自己的问题时（报错后面写着「运行 pnpm ruleo bug」的那些），ruleo 把这次报错记进 `~/.ruleo/bugs/`，一次一个 JSON 文件，只留最近 10 条。记的是时间、ruleo 和 Node 的版本、系统、ruleo 是怎么装的、运行的命令、`code`、报错和沿 `cause` 的完整堆栈（不加 `--debug` 也记全）、出错的内置命令。写之前脱敏：

- 家目录换成 `~`（家目录是符号链接时，它指向的真实路径也换）
- 网址里的用户名和密码去掉（`https://user:token@host` → `https://host`）
- 格式明确的密钥（GitHub、GitLab、npm 的 token，私钥，JWT 等，和 [`ai push`](#ai-push) 查的是同一份）换成 `[去掉的密钥：种类]`

脱敏只认格式明确的，报错里自己写出的公司内部地址、项目名不会去掉：提交之前看一遍。记不下来（家目录只读）不影响报错和退出码。

| 谁在运行        | 做什么                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 终端前的人      | 先在终端里显示要提交的内容，再复制到剪贴板、在浏览器里打开预填好标题和正文的新建 issue 页面                              |
| agent、CI、管道 | 不开浏览器、不动剪贴板，输出内容和新建 issue 的地址                                                                      |
| `--json`        | 同上，`data` 是 `{ title: string; body: string; url?: string; prefilled?: 'all' \| 'title' \| 'none'; record?: string }` |

- 剪贴板：macOS 用 `pbcopy`，Windows 用 `clip`，Linux 依次试 `wl-copy`（Wayland）、`xclip`、`xsel`；都没有时（如 ssh 登录的服务器上）用 OSC 52 让终端复制，终端不支持的话从屏幕上手动复制
- 浏览器：macOS 用 `open`，Windows 用 `rundll32`，Linux 用 `xdg-open`；命令在 1.5 秒内以非 0 退出（如没有图形界面）时算打不开，输出地址让人自己打开
- 新建 issue 的页面按 ruleo 的仓库地址认：域名里有 `github` 是 GitHub（`/issues/new?title=&body=`），有 `gitlab` 是 GitLab（`/-/issues/new?issue[title]=&issue[description]=`），都不是时只打开 issues 页面、什么都不填（`prefilled` 是 `'none'`，剪贴板里是标题和正文）。地址超过 8000 个字符（堆栈很长）时只预填标题，`prefilled` 是 `'title'`，剪贴板里只有正文
- ruleo 还没有配置仓库地址时没有 `url`，只输出、复制内容，提示把它发给 ruleo 的维护者
- `record` 是用的那条记录的 id；只整理环境信息时没有。在选择列表里按 Esc 取消，退出码 `130`

## 报错 {#errors}

退出码都是 `2`。`--json` 时在 `error.code` 里；`check`、`info` 里某条子命令自己出错时，在那一条的 `error.code` 里，其他的照常给出结果。

要联网的几条（下表里的 `AI_CLONE_FAILED`、`AI_FETCH_FAILED`、`AI_PUSH_FAILED`、`CREATE_FETCH_FAILED`、`GENERATE_FETCH_FAILED`、`UPDATE_QUERY_FAILED`）失败时，ruleo 先看是不是连不上：域名解析不了、连接被拒、超时、网络不可达、握手时连接断了。是的话 code 不变，第一行换成检查网络、需要 VPN 的先连上，并说出连不上哪个 host（从 git、包管理器的输出里认，只写 host，不带地址里的用户名和密码），原来的说明和原文接在后面。鉴权失败、地址写错、源里没有这个包不算，第一行照旧。见 [私有源和仓库要连 VPN 时](./install#vpn)。

| code                                                                     | 什么时候                                                                                                                                                                                                   |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNKNOWN_COMMAND`                                                        | 没有这个命令（会提示相近的）                                                                                                                                                                               |
| `UNKNOWN_SUBCOMMAND`                                                     | 命令下面没有这个子命令（会提示相近的，列出所有子命令）                                                                                                                                                     |
| `MISSING_SUBCOMMAND`                                                     | 命令带子命令、没有默认的那条，却没写子命令                                                                                                                                                                 |
| `OPTION_BEFORE_SUBCOMMAND`                                               | 每次只执行一条的命令，参数写在了子命令名前面；报错里给出改好的命令                                                                                                                                         |
| `PASSTHROUGH_GLOBAL_FLAG`                                                | 原样转发的命令（如 `i18n`），`--json` 或 `--patch` 写在了命令名前面；`--json` 的报错里给出改好的命令                                                                                                       |
| `OPTION_BEFORE_COMMAND`                                                  | 命令名前面写了全局参数以外的参数                                                                                                                                                                           |
| `UNKNOWN_OPTION` 等                                                      | 参数写错：不认识、缺值、缺必填的、值不对                                                                                                                                                                   |
| `CONFIG_LOAD_FAILED`、`CONFIG_INVALID`                                   | `ruleo.config.ts` 加载失败或形状不对。`create`、`self-update`、`changelog`、`completion`、`bug` 不依赖项目配置，这时只警告、只用内置插件照常执行                                                           |
| `PLUGIN_DUPLICATE`                                                       | 两个插件同名，或和内置插件同名：改 `ruleo.config.ts`                                                                                                                                                       |
| `WORKSPACE_INVALID`                                                      | 某个包的 `package.json` 写错；`pnpm-workspace.yaml` 的 `packages` 认不出来，用 `pnpm ls` 也列不出包                                                                                                        |
| `CWD_NOT_FOUND`                                                          | 当前目录已经被删除或改名                                                                                                                                                                                   |
| `SUBCOMMAND_CONFLICT`、`SUBCOMMAND_TARGET_INVALID`                       | 插件往命令里加的子命令重名（别名算在一起）；要加进去的命令不存在，或者不收别的插件加的                                                                                                                     |
| `COMMAND_CONFLICT`                                                       | 两个插件注册了同名的命令（别名算在一起）                                                                                                                                                                   |
| `AFFECTED_NOT_GIT`                                                       | 用了 `--changed`，但不在 git 仓库里、还没有提交、没装 git，或 git 不让访问这个仓库（报错里带着 git 的原话）                                                                                                |
| `AFFECTED_NO_BASE`                                                       | 用了 `--changed`，但找不到主分支，或当前分支和它没有共同的提交                                                                                                                                             |
| `CHECK_TURBO_NOT_FOUND`                                                  | 有 `turbo.json` 却没装 turbo                                                                                                                                                                               |
| `CHECK_TURBO_FAILED`                                                     | turbo 自己没跑起来（`turbo.json` 写错等），或中途被结束、不能确认每个包都跑过；报错里带着 turbo 的输出                                                                                                     |
| `CHECK_TOOL_NOT_FOUND`                                                   | 要用的命令没装（pnpm）                                                                                                                                                                                     |
| `TURBO_CONFIG_NOT_FOUND`                                                 | `turbo-discover`：没找到 `turbo.json`                                                                                                                                                                      |
| `TURBO_NOT_FOUND`、`TURBO_FAILED`                                        | `turbo-discover`：没装 turbo、turbo 自己报错                                                                                                                                                               |
| `TURBO_DISCOVER_SETTINGS`                                                | `package.json` 的 `turboDiscover` 字段写错                                                                                                                                                                 |
| `TURBO_DISCOVER_GIT`                                                     | `turbo-discover --patch`：没装 git，或 `git diff` 运行失败（补丁由它生成）                                                                                                                                 |
| `INFO_DEPCRUISE_CONFIG_FAILED`                                           | `info layers`：包的 `.dependency-cruiser.*` 加载时出错                                                                                                                                                     |
| `INFO_DEPCRUISE_OUTDATED`                                                | `info layers`：装的 `@ruleo/depcruise-config` 还没有 `describeConfig`                                                                                                                                      |
| `INFO_DEPCRUISE_MISMATCH`                                                | `info layers`：`@ruleo/cli` 和 `@ruleo/depcruise-config` 的版本对不上                                                                                                                                      |
| `INFO_DEPCRUISE_BROKEN`                                                  | `info layers`：装的 `@ruleo/depcruise-config` 加载不了，重新安装依赖                                                                                                                                       |
| `RUN_UNKNOWN_PACKAGE`                                                    | `run`：没有这个包（会提示相近的），或写的是空的                                                                                                                                                            |
| `RUN_AMBIGUOUS_PACKAGE`                                                  | `run`：几个包去掉 scope 后同名，要写全名                                                                                                                                                                   |
| `RUN_UNKNOWN_SCRIPT`                                                     | `run`：包里没有这个脚本，报错里列出能运行的                                                                                                                                                                |
| `RUN_NO_TERMINAL`                                                        | `run`：没有终端（CI、agent、管道），又没写全包和脚本                                                                                                                                                       |
| `RUN_NO_HISTORY`                                                         | `run`：写了 `-` 或 `_`，这个仓库里还没有用 `ruleo run` 运行过                                                                                                                                              |
| `RUN_JSON_WITH_SCRIPT`                                                   | `run`：`--json` 和脚本名一起写了                                                                                                                                                                           |
| `RUN_PNPM_NOT_FOUND`                                                     | `run`：没装 pnpm                                                                                                                                                                                           |
| `DEPS_NAMES_REQUIRED`                                                    | `deps update`：没写升级哪些，又没有终端可以选                                                                                                                                                              |
| `DEPS_CONFLICTING_OPTIONS`                                               | `deps update`：`--all` 和依赖名、`--minor` 一起写了；`deps catalog`：依赖名和 `--all` 写了不止一种                                                                                                         |
| `DEPS_UNKNOWN_DEPENDENCY`                                                | `deps update`、`catalog`：仓库里没有哪个包写了这个依赖                                                                                                                                                     |
| `DEPS_BLOCKED`                                                           | `deps update`：写明的依赖里有升了会冲突的，一个都没升                                                                                                                                                      |
| `DEPS_VERSION_MISMATCH`                                                  | `deps catalog`：写明的依赖在各处的版本不一样，又没写 `--highest`                                                                                                                                           |
| `DEPS_NOT_WORKSPACE`                                                     | `deps catalog`：项目只有一个包                                                                                                                                                                             |
| `DEPS_QUERY_FAILED`                                                      | `deps`：查不到新版本（没装 pnpm、没有 lockfile、连不上源）                                                                                                                                                 |
| `DEPS_INSTALL_FAILED`                                                    | `deps update`、`catalog`：`pnpm install` 失败，改过的文件和 lockfile 已经还原                                                                                                                              |
| `DEPS_PATCH_FAILED`                                                      | `deps`：`--patch` 要用的 git 运行失败                                                                                                                                                                      |
| `DEPS_WORKSPACE_FILE_INVALID`                                            | `deps`：`pnpm-workspace.yaml` 或里面的 catalog 写法认不出来（如写在一行的花括号里）                                                                                                                        |
| `I18N_NOT_INSTALLED`                                                     | `i18n`：从当前目录往上到仓库根目录都没装 `@x18n/cli`                                                                                                                                                       |
| `I18N_BROKEN_INSTALL`                                                    | `i18n`：装的 `@x18n/cli` 的 `package.json` 读不出来或没有入口（`bin`），重新安装依赖                                                                                                                       |
| `AI_EMPTY_OPTION`                                                        | `ai init`、`pin`、`push`：仓库地址、版本或文件名写了却是空的（多半是脚本里的变量没有值）                                                                                                                   |
| `AI_ALREADY_INITIALIZED`                                                 | `ai init`：已经接入过，要换仓库加 `--force`                                                                                                                                                                |
| `AI_CLONE_FAILED`                                                        | `ai init`：团队仓库克隆不下来                                                                                                                                                                              |
| `AI_TEAM_INVALID`                                                        | `ai`：团队仓库的内容写错了，报错里列出全部问题                                                                                                                                                             |
| `AI_NOT_INITIALIZED`                                                     | `ai`：还没有 `init`                                                                                                                                                                                        |
| `AI_TEAM_REPO_MISSING`                                                   | `ai`：`~/.ruleo/ai/` 下团队仓库的克隆不见了，重新 `init --force`                                                                                                                                           |
| `AI_TEAM_REPO_BROKEN`                                                    | `ai`：团队仓库的克隆换不到要用的版本（如留着 git 的锁），按报错里 git 的提示处理                                                                                                                           |
| `AI_STATE_BROKEN`                                                        | `ai`：`~/.ruleo/ai/` 下的配置或账本读不出来                                                                                                                                                                |
| `AI_BUSY`                                                                | `ai`：另一个会写文件的子命令（或自动同步）运行了半分钟以上                                                                                                                                                 |
| `AI_FILE_CHANGED`                                                        | `ai`：要写的文件刚被别的程序改过，重新运行                                                                                                                                                                 |
| `AI_BACKGROUND_CONFLICT`                                                 | `ai pull`：`--background` 和 `--dry-run`、`--force` 一起写了                                                                                                                                               |
| `AI_SCOPE_REQUIRED`                                                      | `ai role`、`pin`、`unpin`、`push`：两个范围都接入了，要写 `--scope`                                                                                                                                        |
| `AI_TOOL_NOT_CONNECTED`                                                  | `ai uninstall`、`auto-sync`：写的工具没有接入                                                                                                                                                              |
| `AI_ROLE_NOT_FOUND`、`AI_ROLE_CONFLICT`                                  | `ai role`、`init --role`：团队仓库里没有这个角色；`--clear` 和角色名一起写了                                                                                                                               |
| `AI_REF_NOT_FOUND`、`AI_REF_AMBIGUOUS`                                   | `ai pin`（和固定以后的 `pull`）：团队仓库里没有这个版本；有同名的分支和 tag                                                                                                                                |
| `AI_FETCH_FAILED`                                                        | `ai pin`、`push`：团队仓库拉不下来                                                                                                                                                                         |
| `AI_APPROVE_VERSION_REQUIRED`、`AI_APPROVE_BY_USER`、`AI_HOOK_NOT_FOUND` | `ai approve`：没有终端又没写 `名字@版本`；在 agent 里运行；没有这个还没同意的 hook 或 skill                                                                                                                |
| `AI_AUTO_SYNC_STATE_REQUIRED`                                            | `ai auto-sync`：没写 `on` 或 `off`，或写了别的词                                                                                                                                                           |
| `AI_PUSH_FILE_NOT_FOUND`                                                 | `ai push`：写的文件不存在                                                                                                                                                                                  |
| `AI_PUSH_SECRET`                                                         | `ai push`：要推的内容里有密钥，报错里有文件和行号                                                                                                                                                          |
| `AI_PUSH_INVALID`                                                        | `ai push`：推上去以后团队仓库会读不出来，报错里列出全部问题                                                                                                                                                |
| `AI_PUSH_CONFIRM_REQUIRED`                                               | `ai push`：没有终端又没写 `--yes`                                                                                                                                                                          |
| `AI_PUSH_DENIED`、`AI_PUSH_FAILED`                                       | `ai push`：没有写权限；提交或推送失败                                                                                                                                                                      |
| `AI_GIT_NOT_FOUND`                                                       | `ai`：没装 git                                                                                                                                                                                             |
| `CREATE_*`                                                               | `create`、`upgrade-template`：见 [创建项目的参考](/reference/create#errors)                                                                                                                                |
| `TEMPLATES_TARGET_UNAVAILABLE`                                           | `templates init`：目标目录不是空的，或者是一个文件                                                                                                                                                         |
| `TEMPLATES_EMPTY_OPTION`、`TEMPLATES_PATCH_UNSUPPORTED`                  | `templates init`：目录写成了空的；写了 `--patch`，它只能真的新建                                                                                                                                           |
| `TEMPLATES_GIT_MISSING`、`TEMPLATES_WRITE_FAILED`                        | `templates init`：没装 git；写文件或 `git init` 失败                                                                                                                                                       |
| `GENERATE_NO_SOURCE`                                                     | `generate`：`ruleo.config.ts` 的 `template` 里没有 `source`，也没有配置 `generate.source`、没写 `--source`                                                                                                 |
| `GENERATE_FETCH_FAILED`                                                  | `generate`：拉取模板仓库失败                                                                                                                                                                               |
| `GENERATE_CONFIG_INVALID`                                                | `generate`：`generate.names` 和模板仓库对不上                                                                                                                                                              |
| `GENERATE_MANIFEST_INVALID`                                              | `generate`：模板仓库的 `generators.json` 缺失或写错                                                                                                                                                        |
| `GENERATE_TEMPLATE_INVALID`                                              | `generate new`：模板文件写错，如用了没定义的变量                                                                                                                                                           |
| `GENERATE_EMPTY_OPTION`                                                  | `generate`：`--source`、`--ref`、`--package` 写了却是空的                                                                                                                                                  |
| `GENERATE_UNKNOWN_GENERATOR`                                             | `generate new`：没有这个生成器                                                                                                                                                                             |
| `GENERATE_INVALID_NAME`                                                  | `generate new`：名字不符合规则                                                                                                                                                                             |
| `GENERATE_MALFORMED_SET` 等                                              | `generate new`：`--set` 写错：没有 `=`、没有这个选项（`GENERATE_UNKNOWN_OPTION`）、重复（`GENERATE_DUPLICATE_OPTION`）、值不在可选范围里（`GENERATE_INVALID_CHOICE`）、缺必填（`GENERATE_MISSING_OPTION`） |
| `GENERATE_INVALID_PATH`                                                  | `generate new`：代入名字和选项后，路径写到了基准目录外面，或两个文件的路径撞上，或名字太长文件系统放不下                                                                                                   |
| `GENERATE_UNKNOWN_PACKAGE`、`GENERATE_NO_PACKAGE`                        | `generate new`：没有这个包；没写 `--package` 又认不出写到哪个包                                                                                                                                            |
| `GENERATE_PACKAGE_UNUSED`                                                | `generate new`：写到仓库根目录的生成器不接受 `--package`                                                                                                                                                   |
| `GENERATE_NO_FRAMEWORK`、`GENERATE_FRAMEWORK_UNSUPPORTED`                | `generate new`：认不出目标包的框架；生成器没有这个框架的版本                                                                                                                                               |
| `GENERATE_READ_FAILED`                                                   | `generate new`：看不了目标位置上现在有什么（没有读权限），一个文件都没写                                                                                                                                   |
| `GENERATE_WRITE_FAILED`                                                  | `generate new`：写文件失败（权限、磁盘空间）                                                                                                                                                               |
| `GENERATE_PATCH_BINARY`                                                  | `generate new --patch`：要生成的文件里有二进制文件，放不进补丁                                                                                                                                             |
| `UPDATE_QUERY_FAILED`                                                    | `self-update`：查不到最新版本（网络不通、`.npmrc` 里的源不对、pnpm 和 npm 都没有），报错里给出问的是哪条命令和原因                                                                                         |
| `SELF_UPDATE_IN_PROJECT`、`SELF_UPDATE_SOURCE`                           | `self-update`：ruleo 装在项目里，或直接跑的源码，按报错里给的命令更新                                                                                                                                      |
| `SELF_UPDATE_OTHER_MANAGER`                                              | `self-update`：ruleo 是别的包管理器全局安装的，运行报错里给出的命令                                                                                                                                        |
| `SELF_UPDATE_UNKNOWN_INSTALL`                                            | `self-update`：认不出 ruleo 是怎么装的，pnpm 也不认，用当初安装的方式更新                                                                                                                                  |
| `SELF_UPDATE_TEMPORARY`                                                  | `self-update`：`npx` 这类临时运行的，下次运行时写上新版本号                                                                                                                                                |
| `SELF_UPDATE_JSON`                                                       | `self-update`：`--json` 没有和 `--check` 一起用                                                                                                                                                            |
| `CHANGELOG_INVALID_VERSION`                                              | `changelog`：`--since` 写的不是完整的版本号                                                                                                                                                                |
| `COMPLETION_PATCH_UNSUPPORTED`                                           | `completion`：装补全要写家目录里的文件，不能只输出补丁，去掉 `--patch`                                                                                                                                     |
| `COMPLETION_STARTUP_READONLY`                                            | `completion`：启动文件没有写权限，把报错里给出的两行加进去（或加进生成它的配置）                                                                                                                           |
| `PLUGIN_CRASHED` 等 `PLUGIN_*`                                           | 插件出错了：修复插件，或从 `ruleo.config.ts` 里去掉它；内置插件出错时升级 `@ruleo/cli`，还不行就运行 `pnpm ruleo bug` 提 issue                                                                             |
| `INTERNAL`、`UNCAUGHT`                                                   | ruleo 自己出错了，运行 `pnpm ruleo bug` 提 issue；有没被接住的异常，多半来自插件里没有 `await` 的 Promise，加 `--debug` 看堆栈（正在跑的是外部插件时算它的）                                               |

内核的 code 在 `packages/cli/src/core/errors.ts` 的 `ERROR_KINDS` 里，插件自己的（`CHECK_*`、`TURBO_*`、`INFO_*`、`RUN_*`、`CREATE_*`、`GENERATE_*`、`AI_*`、`SELF_UPDATE_*`、`CHANGELOG_*`）在各插件里。
