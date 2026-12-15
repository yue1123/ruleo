# ruleo 的命令

`ruleo` 来自 `@ruleo/cli`，装成 devDependency，用 `pnpm ruleo <命令>` 调用；`package.json` 的脚本里直接写 `ruleo <命令>`。怎么用见 [指南：ruleo](/guide/ruleo)，这一页按条目查。

```
用法：pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]

命令：
  check               跑所有检查，汇总结果（check）
    check typecheck   类型检查：各包的 typecheck 脚本（check）
    check lint        lint：各包的 lint 脚本（check）
    check depcheck    依赖方向和依赖卫生：各包的 depcheck 脚本（check）
    check knip        没人用的文件、导出和依赖：根目录的 knip 脚本（check）
    check test        测试：各包的 test 脚本（check）
    check turbo       turbo 里声明的任务，配置和脚本实际做的事对得上（turbo-discover）
  info                项目结构：仓库和各包的类型、分层表、目录约定（info）
    info project      仓库形态，每个包的目录、框架和脚本（info）
    info layers       分层表和目录约定：每层的目录、放什么、可以引用哪些层（info）
  turbo-discover      扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了（turbo-discover）
  run                 列出各包的脚本，搜索、选一个运行（run）
  generate            按模板仓库里的生成器生成页面、组件等常用代码（generate）
    generate list     列出生成器，每个带一条能直接运行的用法（generate）
    generate new      按一个生成器新建文件；只新建，有冲突时一个都不写（generate）
  ai                  把团队仓库里的 rules、skills 和 MCP 同步进各个 AI 工具（ai）
    ai init           接入团队仓库：克隆到 ~/.ruleo/ai/、记下配置，不写任何工具的文件（ai）
    ai pull           拉取团队仓库，写进各个 AI 工具；只改 ruleo 自己写过的（ai）
    ai status         不拉取，列出和团队仓库还差什么；有差别时退出码 1（ai）
    ai uninstall      撤回 ruleo 写过的全部内容（ai）

全局参数：
  -h, --help          查看用法
  --json              输出 JSON（报错也是）
  --patch             只输出各项给出的改法（git diff）
  --debug             在 stderr 打印每一步做了什么、花了多久，报错带堆栈

运行 pnpm ruleo <命令> --help 查看命令的参数，pnpm ruleo <命令> <子命令> --help 查看子命令的。
```

命令的用法以 `--help` 为准；`pnpm ruleo --help --json` 输出结构化的命令列表（每条命令和子命令的参数、来自哪个插件；带子命令的命令用 `multiple` 写明一次能不能执行几条，默认的那一条在 `defaultSubcommand`）。

## 所有命令共用的约定 {#conventions}

语法是 `pnpm ruleo [全局参数] <命令> [子命令] [参数]`。全局参数写在哪里都行，命令自己的参数写在命令名后面。

有的命令下面挂着子命令（插件用 `subcommands` 声明，`pnpm ruleo --help` 里缩进列在命令下面，写成 `命令 子命令`）。每条子命令有自己的帮助：`pnpm ruleo check lint --help`。按一次能执行几条分两种：

|                      | 一次可以执行几条                                     | 每次只执行一条                                                    |
| -------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| 内置的               | `check`、`info`                                      | `generate`、`ai`                                                  |
| 不写子命令时         | 全部执行，结果汇总成一份                             | 执行默认的那一条；没有默认的，要写子命令                          |
| 写几个名字           | 只执行这几条，按写的顺序输出                         | 第二个词起是这条子命令的位置参数                                  |
| 参数                 | 几条共用，写在子命令名前后都行                       | 每条有自己的，写了别的子命令的参数报 `UNKNOWN_OPTION`             |
| 子命令名写在哪       | 命令名后面任意位置：`pnpm ruleo check --changed lint` | 紧跟在命令名后面，中间只能有全局参数：`pnpm ruleo ai pull --force` |
| 其中一条自己出错时   | 只影响它，其他的照常给出结果                         | 就是整个命令出错                                                  |
| 别的插件能不能往里加 | 能，帮助里标出来自哪个插件                           | 不能                                                              |

`--json` 里每一条的 `name` 是全名，如 `"check lint"`、`"ai pull"`。

每次只执行一条的，参数写在了子命令名前面时，报错里给出改好的命令：

```
$ pnpm ruleo ai --scope user pull
把子命令名 pull 挪到 ai 后面、参数前面：pnpm ruleo ai pull --scope user。
```

只写命令名时，后面直接写的参数归默认的那一条：`pnpm ruleo ai --scope user` 等于 `pnpm ruleo ai status --scope user`。下面的 `release` 是 [实施方案](/contributing/ruleo-cli#plugin-api) 里的示例插件，看得到默认的是哪一条：

```
$ pnpm ruleo release --help
用法：pnpm ruleo release [子命令] [参数] [--json] [--patch] [--debug]

发布相关的操作（release）

子命令（不写时执行 status）：
  publish             发布一个应用
  status              各应用最近一次发布的版本

运行 pnpm ruleo release <子命令> --help 查看子命令的参数。
```

| 全局参数       | 作用                                                                              |
| -------------- | --------------------------------------------------------------------------------- |
| `--json`       | stdout 上只有一份 JSON，报错也是                                                  |
| `--patch`      | stdout 上只有各项给出的改法（git diff），可以交给 `git apply`                     |
| `--debug`      | 在 stderr 打印每一步做了什么、花了多久，报错带原因和堆栈；也可以设 `RULEO_DEBUG=1` |
| `--help`、`-h` | 帮助，不执行                                                                      |

| 退出码 | 意思                                                             |
| ------ | ---------------------------------------------------------------- |
| `0`    | 通过                                                             |
| `1`    | 发现了问题（有一条没通过）                                       |
| `2`    | 命令本身出错：参数写错、配置写错、工具没装、某条子命令自己出错了 |

- 结果只写到 stdout，整个运行写一次；日志和调试信息写到 stderr
- 文字输出里每条命令或子命令一行状态，后面是它的正文；正文分了段（中间有空行）的，和下一条之间也空一行
- 没有接着终端时不提问，缺参数直接报错
- 例外是 `run` 运行脚本时：stdout 和 stdin 交给脚本，退出码是脚本的退出码，不输出状态行
- 报错的第一行是一句完整的改法；`--json` 时报错是 `{ "ok": false, "error": { "code", "kind", "message" } }`，`code` 是稳定的

### 文字输出的颜色 {#color}

文字输出在终端里带颜色，给程序读的时候是纯文本：

| 情况                                               | 上不上色                                                  |
| -------------------------------------------------- | --------------------------------------------------------- |
| stdout 接着终端                                    | 上                                                        |
| stdout 接着管道，或重定向到文件                    | 不上                                                      |
| 由 agent 运行（环境变量 `AI_AGENT`、`CLAUDECODE`） | 不上                                                      |
| 设了 `NO_COLOR`（非空），或 `TERM=dumb`            | 不上                                                      |
| 设了 `FORCE_COLOR`（非空）                         | 听它的：`0`、`false` 是不上，其他值是上；比上面几条都优先 |
| `--json`、`--patch`                                | 从不上                                                    |

状态行由 ruleo 上色（`✓` 绿，`✗` 和 `!` 红，名字加粗）；正文的颜色由各条命令自己加，`run` 的选择列表也一样，都按同一个开关。

agent 的环境变量会被子进程继承：从 agent 会话里打开的 shell 里，人对着终端看也是纯文本。这时设 `FORCE_COLOR=1`。

## check {#check}

```
用法：pnpm ruleo check [子命令...] [--changed] [--json] [--patch] [--debug]
```

| 参数          | 作用                                                          |
| ------------- | ------------------------------------------------------------- |
| `[子命令...]` | 只跑写了名字的几条：`pnpm ruleo check lint test`；不写就全部跑 |
| `--changed`   | 只查这次改动影响到的包，规则见 [下面](#changed)               |

### 子命令 {#check-items}

| 子命令            | 来自           | 跑什么                                           | 跳过的情况                                                                         |
| ----------------- | -------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `check typecheck` | check          | 各包的 `typecheck` 脚本                          | 没有包有这个脚本                                                                   |
| `check lint`      | check          | 各包的 `lint` 脚本                               | 同上                                                                               |
| `check depcheck`  | check          | 各包的 `depcheck` 脚本                           | 同上                                                                               |
| `check knip`      | check          | 根目录的 `knip` 脚本，只跑一次                   | 根目录没有这个脚本；`--changed` 时没有包受影响                                     |
| `check test`      | check          | 各包的 `test` 脚本                               | 没有包有这个脚本                                                                   |
| `check turbo`     | turbo-discover | 和 `pnpm ruleo turbo-discover --check` 同一套判断 | 没有 `turbo.json`；`--changed` 时改动没碰 `package.json`、`turbo.json`、`tsconfig` |

脚本怎么运行：

| 项目                                 | 做法                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------- |
| 根目录有 `turbo.json`（或 `.jsonc`） | `turbo run <脚本>`，没变的包命中缓存；`--changed` 时用 `--filter` 选包 |
| 有 `turbo.json`，但没声明这个任务    | 改成下面的逐包运行                                                     |
| 没有 turbo                           | 在每个有这个脚本的包里 `pnpm run <脚本>`，同时最多 4 个包              |

- monorepo 的根目录不算一个包，它的同名脚本不跑。例外：没有 turbo，而且根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包（根目录本身是应用）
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

| 字段                    | 含义                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `ok`                    | 全部通过                                                                                  |
| `items[].name`          | 全名：`check 子命令`                                                                      |
| `items[].plugin`        | 来自哪个插件                                                                              |
| `items[].status`        | `ok` 通过、`issues` 发现问题、`error` 这条子命令自己出错了（此时带 `error`，没有 `data`） |
| `items[].durationMs`    | 耗时（毫秒），包含排队等前面几条的时间                                                    |
| `items[].issues`        | 每个出错的包一条                                                                          |
| `items[].data.script`   | 跑的是哪个脚本                                                                            |
| `items[].data.runner`   | `turbo` 或 `pnpm`：这次是怎么跑的                                                         |
| `items[].data.packages` | 查了哪些包：`name`、`dir`（相对仓库根目录，根目录是 `.`）、`ok`，失败的带 `output`        |
| `items[].data.skipped`  | 跳过时才有，写着原因                                                                      |

现在的 `issues` 是每个包一条，问题的细节在 `output` 里，是工具的原始输出。以后会解析成每个问题一条（文件、行号、规则名）。

`check turbo` 的 `data` 是 `turbo-discover` 的完整结果，见 [下面](#turbo-discover)。

## info {#info}

```
用法：pnpm ruleo info [子命令...] [--json] [--patch] [--debug]
```

给出项目的结构，只描述、不检查：读得出来退出码就是 `0`。没有自己的参数；写了子命令的名字只看那几块，如 `pnpm ruleo info layers`。在仓库的哪个目录运行，给的都是整个仓库。

| 子命令         | 来自 | 给出什么                                                     | 数据从哪来                                                       |
| -------------- | ---- | ------------------------------------------------------------ | ---------------------------------------------------------------- |
| `info project` | info | 单包还是 monorepo、有没有 turbo、包管理器、Node 版本；每个包 | 各包的 `package.json`，根目录有没有 `turbo.json`                 |
| `info layers`  | info | 每个配了依赖检查的包：分层表、每层的目录建了没有、目录约定   | 包的 `.dependency-cruiser.*` 和项目装的 `@ruleo/depcruise-config` |

插件可以往 `info` 里加自己的子命令，输出里排在内置的后面，括号里是插件名。

文字输出每条子命令一块，例子见 [指南](/guide/ruleo#info)。每行不超过 100 列（汉字占两列），放不下的自己折行、续行对齐，所以窄一点的终端里表格也不会散；这个宽度是固定的，不随终端变，管道那头读到的和终端里看到的是同一份。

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
| `packages[].framework`       | `@ruleo/depcruise-config` 的预设名（`vue`、`react`）                                       |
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
| 装的 `@ruleo/depcruise-config` 还没有 `describeConfig`                 | 这一项报错，`INFO_DEPCRUISE_OUTDATED`                        |
| 装的 `@ruleo/depcruise-config` 加载不了（安装被中断、缺了依赖）        | 这一项报错，`INFO_DEPCRUISE_BROKEN`                          |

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

| 参数        | 作用                                                                     |
| ----------- | ------------------------------------------------------------------------ |
| `--check`   | 有「配置可疑」时以 1 退出；不带时只是报告，退出码是 0                    |
| `--verbose` | 列出每个脚本的类别和判断依据                                             |
| `--patch`   | 只输出对 `turbo.json` 的改法；没有确定的改法时什么都不输出               |
| `--json`    | `items[0].data` 是完整的结果：`root`、`packageCount`、`scripts`、`fixes` |

报告怎么读、人工判断怎么写，见 [指南：turbo-discover](/guide/turbo)。

## run {#run}

```
用法：pnpm ruleo run [<package>] [<script>] [<args...>] [--json] [--patch] [--debug]
```

| 参数        | 作用                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<package>` | 哪个包，写法见下表；只写这一个时当作搜索词，预先填进列表的搜索框                                                                                                                  |
| `<script>`  | 脚本名，要写全；写了就直接运行，不打开列表                                                                                                                                        |
| `<args...>` | 传给脚本的参数，写在 `--` 后面；`--json` 这类全局参数写在 `--` 后面时也原样交给脚本                                                                                               |
| `--json`    | 列出脚本，`items[0].data` 是 `[{ package, dir, script, command, description? }]`（`description` 来自 [脚本说明](#script-descriptions)，没写时没有这个字段）；写了包就只列这个包的 |

| `<package>` 的写法 | 例子                    |
| ------------------ | ----------------------- |
| 包名               | `@ruleo/cli`             |
| 相对根目录的目录   | `packages/cli`、`.`     |
| 去掉 scope 的短名  | `cli`，只有一个包叫它时 |

| 情况                          | 做什么                                       |
| ----------------------------- | -------------------------------------------- |
| `--json` 又写了脚本           | 报错 `RUN_JSON_WITH_SCRIPT`                  |
| `--json`                      | 列出脚本                                     |
| 写了包和脚本                  | 直接运行                                     |
| 接着终端                      | 打开列表                                     |
| 以上都不是（CI、agent、管道） | 报错 `RUN_NO_TERMINAL`；写了包就列出它的脚本 |

运行脚本时：

- 在包目录里起 `pnpm run <脚本> [参数…]`，stdin、stdout、stderr 都交给它；从仓库里哪个目录起都和 `cd 包目录 && pnpm run <脚本>` 一样，pre / post 钩子照跑
- Windows 上 pnpm 是 `pnpm.cmd`，经 `cmd.exe` 起，参数照原样交给脚本
- 先在 stderr 打一行等价的命令（不上色）：子包是 `$ pnpm --filter <包名> run <脚本> [参数…]`，根目录是 `$ pnpm -w run <脚本>`（不是 monorepo 时没有 `-w`）
- 退出码是脚本的退出码；脚本被信号结束时是 128 + 信号编号
- 按 `Ctrl+C` 时由脚本自己处理，ruleo 等它退出；只发给 ruleo 的 SIGTERM 转给脚本

列表里：

| 按键                                    | 作用                                                      |
| --------------------------------------- | --------------------------------------------------------- |
| 文字、`Backspace`、`←` `→`、`Ctrl+U` 等 | 搜索（编辑键和 shell 里一样，由 readline 处理）           |
| `↑` `↓`                                 | 移动                                                      |
| `Enter`                                 | 运行选中的；没有匹配时提示 `no matching script`，列表留着 |
| `Esc`、`Ctrl+C`                         | 取消，以 130 退出，ruleo 不输出                            |

- 列出根目录和每个包 `package.json` 里的脚本，根目录第一，其余按目录排序；当前目录所在的包排在前面
- 搜索看包名、脚本名和 [脚本说明](#script-descriptions)，不看命令的内容；空格隔开的每个词都要命中，按命中的方式排序（脚本名完全相同的最前，只命中说明的排在命中名字的后面）
- 同一个包的脚本排在一起：组按组里最匹配的一个排（当前目录所在的包在分数相同时优先），包名去掉 `@scope/`（去掉后和别的包重名时写全名），只写在每组的第一行和滚动后可见的第一行；光标所在行的竖线和脚本名用这个包的颜色、脚本名加粗（根目录用亮白）；当前目录所在的包标着 `◉` 和 `cwd`
- 写了说明的脚本，每行在脚本名后面显示说明（脚本名补齐成一列）；只有光标所在的行再显示命令，太长时按终端宽度截断（先保说明）
- 搜索框右边是脚本数，搜索时是「匹配数 / 总数」
- 列表最多 12 行（终端矮时更少），光标尽量在中间；改了搜索词，光标回到最匹配的一个
- 选中或取消后，列表收起成一行留在屏幕上：选中时是包名（同样去掉 `@scope/`）和脚本名，取消时是划掉的搜索词

### 脚本说明 {#script-descriptions}

在根目录的 `ruleo.config.ts` 的 `scriptInfo` 里写脚本是做什么的，`ruleo run` 的列表里显示、能搜到，`--json` 里也带着。`common` 是通用的，按脚本名对每个包里的同名脚本都生效；`packages` 针对某一个包，覆盖通用的。两处都是「脚本名 → 说明」：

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

| 字段                                | 作用                                                                 |
| ----------------------------------- | -------------------------------------------------------------------- |
| `scriptInfo.common.<脚本名>`        | 通用的说明：每个包里叫这个名字的脚本都用它；没有包有这个脚本也不报错 |
| `scriptInfo.packages.<包>.<脚本名>` | 这个包的说明，优先于通用的；写成 `''` 去掉通用的说明                 |
| `scriptInfo.packages` 的键          | 包名、相对根目录的目录（`packages/cli`）或 `.`（根目录）             |

形状不对时（说明要写成字符串、`scriptInfo` 里写了 `common`、`packages` 以外的键）报 `CONFIG_INVALID`。`scriptInfo.packages` 里写了仓库里没有的包、包里没有的脚本时，那条说明不生效，`run` 每次运行都打一条警告说怎么改；别的命令照常运行，不受影响。

说明里的换行和连续空白压成一个空格，列表里一个脚本占一行。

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
| `<generator>`     | `new`         | 必填，生成器名，`pnpm ruleo generate list` 列出全部                                                           |
| `<name>`          | `new`         | 必填，名字，原样当作路径用（`users/[id]`、`orders/OrderCard`），写法看生成器的例子                           |
| `--set 选项=值`   | `new`         | 生成器的选项，可以写多次。没声明的选项、写了两次的、不在可选值里的都报错                                     |
| `--package <包>`  | `new`         | 写到哪个包：包名或相对仓库根目录的目录。不写时是当前目录所在的包；在认不出框架的 monorepo 根目录运行时必须写 |
| `--patch`         | `new`         | 不写文件，输出新文件的 git diff；有二进制文件时报错                                                          |
| `--source <地址>` | `list`、`new` | 临时换一个模板仓库：git 地址或本地目录（相对当前目录）。配置里的 `ref` 不跟过去                              |
| `--ref <版本>`    | `list`、`new` | 临时换一个分支、tag 或 commit                                                                                |

漏写 `new` 时，生成器名会被当成子命令名，报 `UNKNOWN_SUBCOMMAND`：

```
$ pnpm ruleo generate page orders/index --set title=订单
generate 没有 page 这个子命令：可以写 list、new，运行 pnpm ruleo generate --help 查看各自做什么。
```

`new` 怎么处理每个文件：

| 目标路径上现在有什么                                 | 结果                                       |
| ---------------------------------------------------- | ------------------------------------------ |
| 没有                                                 | 新建                                       |
| 内容相同的文件                                       | 不动                                       |
| 内容不同的文件、目录、失效的链接，或上级路径不是目录 | 冲突：退出码 `1`，这次的文件**一个都不写** |

`new` 只新建文件，从不修改已有的文件，所以同一条命令重复运行的结果一样。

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

### --json 的字段 {#generate-json}

| 命令                           | `items[0].data`                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `ruleo generate list`           | `{ source, generators: [{ generator, description, name, options, base, files \| frameworks }] }`                   |
| `ruleo generate new <生成器> …` | `{ generator, framework?, source, files: [{ path, status }] }`，`status` 是 `create`、`unchanged`、`conflict` 之一 |

这一项的 `name` 是全名 `generate list` 或 `generate new`。`data` 里的 `name` 是 `{ description, example, pattern?, project? }`，`project` 是 `ruleo.config.ts` 里加的规则；其余字段和 [generators.json](#generators-json) 里一样。

### generators.json {#generators-json}

生成器和 `create-ruleo` 的项目模板在同一个仓库里，根目录的 `generators.json` 放在 [`templates.json`](./create#manifest) 旁边：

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

| 字段                  | 说明                                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 生成器名（键）        | kebab-case                                                                                                                                                                        |
| `description`         | 必填，列表里显示                                                                                                                                                                  |
| `name.description`    | 必填，说明名字是什么                                                                                                                                                              |
| `name.example`        | 必填，一个能直接用的名字；要符合自己的 `pattern`                                                                                                                                  |
| `name.pattern`        | 正则（`u` 模式），对整个名字匹配，不用写 `^` 和 `$`                                                                                                                               |
| `options.<选项>`      | 选项名是 camelCase，不能叫 `name`、`path`、`directory`。字段有 `description`（必填）、`choices`、`default`、`required`，值都是字符串；有 `choices` 时要写 `default` 或 `required` |
| `files`、`frameworks` | 二选一。`files` 是一个模板目录；`frameworks` 按 `vue` / `react` 各给一个目录，按目标包的依赖选                                                                                    |
| `base`                | `package`（默认）写到目标包的目录下；`root` 写到仓库根目录下，只能配 `files`                                                                                                      |

多写了不认识的字段会报错。

模板目录下的每个文件对应一个输出文件，路径照搬：

| 写法                   | 说明                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 路径里的 `__变量__`    | 换成变量的值，如 `src/pages/__directory__/components/__name__.vue`。`__tests__`、`__mocks__`、`__snapshots__`、`__fixtures__` 原样保留 |
| 内容里的 `<%= 变量 %>` | 换成变量的值。只有这一种写法，不支持条件、循环；Vue 的 `{{ }}` 不受影响                                                                |
| `.template` 后缀       | 输出时去掉。加上它，模板仓库自己的 lint 和类型检查就不会去查模板文件                                                                   |
| 图片、字体等二进制文件 | 内容原样复制                                                                                                                           |

| 变量            | `users/UserCard` 的值                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `path`          | `users/UserCard`                                                                                                 |
| `name`          | `UserCard`                                                                                                       |
| `directory`     | `users`；名字只有一段时是空的                                                                                    |
| 选项名          | `--set` 的值，没写时是 `default`                                                                                 |
| `变量.kebab` 等 | 大小写变换：`.pascal`（`UserCard`）、`.camel`（`userCard`）、`.kebab`（`user-card`）、`.constant`（`USER_CARD`） |

用了没有的变量或变换时报错，指出模板文件和第几行。模板仓库的 CI 应当把每个生成器在模板项目里实际生成一遍，再跑 `pnpm verify`。

## ai {#ai}

把一个团队仓库里的 rules、skills 和 MCP，按每个 AI 工具的格式写进它们读的位置。做法参考 [Tencent/teamai-cli](https://github.com/Tencent/teamai-cli) 的 `teamai init` / `pull` / `uninstall`。

```
用法：pnpm ruleo ai [子命令] [参数] [--json] [--patch] [--debug]

子命令（不写时执行 status）：
  init                接入团队仓库：克隆到 ~/.ruleo/ai/、记下配置，不写任何工具的文件
  pull                拉取团队仓库，写进各个 AI 工具；只改 ruleo 自己写过的
  status              不拉取，列出和团队仓库还差什么；有差别时退出码 1
  uninstall           撤回 ruleo 写过的全部内容
```

| 子命令                             | 参数                                                                                                                                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init <repo>`                      | `<repo>`：团队仓库，git 地址或本地路径（记成绝对路径）；`--scope`：默认 `workspace`，在家目录里运行时是 `user`；`--tool`：只给这些工具同步，可以写多次；`--force`：已经接入过时换成这个团队仓库 |
| `pull`                             | `--scope`；`--force`：你改过的、不是 ruleo 写的同名文件和 MCP 条目也覆盖，团队删掉的也删；`--dry-run`：只列出会改什么                                                                            |
| `status`（只写 `pnpm ruleo ai` 时） | `--scope`。不拉取，用上次拉下来的版本比较                                                                                                                                                       |
| `uninstall`                        | `--scope`；`--force`：你改过的也删；`--dry-run`。全部撤回以后连 `~/.ruleo/ai/` 下这个范围的数据一起删                                                                                            |

- `--scope`：`workspace` 是当前项目，`user` 是家目录（所有项目都生效）。`pull`、`status`、`uninstall` 不写时处理接入过的全部
- 每条子命令只认自己的参数，用了别的子命令的参数报 `UNKNOWN_OPTION`（报错里写明它是哪条子命令的参数），子命令名写错报 `UNKNOWN_SUBCOMMAND`；见 [所有命令共用的约定](#conventions)
- `--json` 里这一项的 `name` 是 `ai pull` 这样的全名
- 不提问：要覆盖、要删别人的东西都靠 `--force` 写明

### 团队仓库的布局 {#ai-team}

```
rules/<名字>.md                    一条规则；frontmatter 里可以写 paths: 只对某些文件生效
skills/<名字>/SKILL.md（和其他文件） 一个 skill，frontmatter 要有 name 和 description
mcp/mcp.json                       MCP 服务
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

团队仓库写错了（skill 缺 `name` / `description`、MCP 字段不对）时报 `AI_TEAM_INVALID`，一次列出全部问题，一个文件都不改。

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

### 归属和冲突 {#ai-ownership}

ruleo 在 `~/.ruleo/ai/` 的账本里记下自己写进去的每个文件和每个 MCP 条目的哈希，按它判断一个东西归谁：

| 情况                                 | `pull` 怎么做                                | `action`     |
| ------------------------------------ | -------------------------------------------- | ------------ |
| 文件不存在（包括你删掉的副本）       | 写                                           | `add`        |
| 和团队的一样（不管是不是 ruleo 写的） | 不动                                         | `current`    |
| 还是 ruleo 上次写的样子，团队改了     | 覆盖                                         | `update`     |
| 团队删了，还是 ruleo 写的样子         | 删掉，并清掉删空的目录（工具自己的目录不删） | `remove`     |
| 你改过                               | 保留，提示怎么取回团队的版本                 | `keep`       |
| 团队删了、你改过                     | 留下，以后归你管                             | `keep`       |
| 同名的文件或 MCP 条目不是 ruleo 写的  | 不动                                         | `skip`       |
| `AGENTS.md` 里的标记不成对、重复     | 不动这个文件                                 | `malformed`  |
| MCP 的 JSON、TOML 配置读不出来       | 不动这个文件                                 | `unreadable` |

- `--force` 让 `keep` 和 `skip` 也覆盖或删除
- 账本里没有的就不是 ruleo 的，内容恰好和团队的一样也不认领：报 `current`，但不记账、不列进 exclude，团队改了以后变成 `skip`，团队删了或 `uninstall` 时都留着。要交给 ruleo 管，运行一次 `pull --force`；账本丢了（删了 `~/.ruleo/ai/`）重新接入后也是这样认回来
- MCP 配置里只改 ruleo 管的条目，别的键、别的条目、JSONC 的注释都留着；Codex 的 `config.toml` 只改 `[mcp_servers.<名字>]` 和它的子表，其余逐字节不动。`mcp_servers` 整个写成一行（`mcp_servers = { … }`）、有括号或引号没收尾的，报 `unreadable`
- ruleo 新建的 `AGENTS.md`、MCP 配置，内容删光以后连文件一起删；你往里面加了东西的留下，以后归你。项目原来就有的留下
- 内容没变时不写文件，`pull` 运行几次结果都一样
- `workspace` 范围下，ruleo 写进项目的副本和新建的文件列进 `.git/info/exclude` 里 `# [ruleo:ai:start <项目>]` 到 `# [ruleo:ai:end <项目>]` 的一段，不出现在 `git status` 里；项目原来就有的文件（如 `AGENTS.md`）改了照样显示。`<项目>` 是 [`~/.ruleo/ai/projects/`](#ai-data) 下的目录名
- 同一个仓库的几个 worktree（和仓库里的几个子项目）共用一个 `.git/info/exclude`，每个项目一段，`pull`、`uninstall` 只动自己的。git 会把每一段都用在所有 worktree 上；删掉 worktree 之前没有 `uninstall` 的，那一段会留下，手动删掉即可
- `uninstall` 遇到 `malformed` 或 `unreadable` 时，别的照常撤回，账本和团队仓库留着：修好那个文件再运行一次 `uninstall`

### 输出和退出码 {#ai-output}

| 退出码 | `pull`、`uninstall`               | `status`                                 |
| ------ | --------------------------------- | ---------------------------------------- |
| `0`    | 同步完了（`keep`、`skip` 只提示） | 已经是最新的                             |
| `1`    | 有 `malformed` 或 `unreadable`    | 还有 `add` / `update` / `remove`，或同左 |
| `2`    | 命令本身出错，见 [报错](#errors)  | 同左                                     |

`keep`、`skip`、`malformed`、`unreadable` 在 `issues` 里，第一句是改法。团队仓库拉不下来时（断网、仓库挪走了）只在 stderr 警告，用上次拉下来的版本。

`--json` 时 `items[0].data`：

```ts
interface AiJson {
  action: 'init' | 'pull' | 'status' | 'uninstall'
  dryRun: boolean // status，或写了 --dry-run
  scopes: {
    scope: 'workspace' | 'user'
    base: string // 项目根目录或家目录
    repo: string
    rev?: string // 团队仓库当前的提交
    tools: string[] // 这次同步给了哪些工具
    missingTools: string[] // --tool 选了、但没装的
    changes: {
      action: 'add' | 'update' | 'remove' | 'current' | 'keep' | 'skip' | 'malformed' | 'unreadable'
      kind: 'file' | 'mcp' | 'rules-block'
      path: string // workspace 相对项目根目录，user 以 ~/ 开头
      name?: string // MCP 条目的名字
      tools: string[]
      orphaned?: true // keep 时：团队仓库里已经没有它了
      reason?: string // unreadable 时读不出来的原因
    }[]
  }[]
}
```

### ruleo 自己的数据 {#ai-data}

都在 `~/.ruleo/ai/`，不放进项目：

```
user/                          --scope user
projects/<目录名>-<哈希>/       --scope workspace，按项目根目录的绝对路径区分
  config.json                  团队仓库、范围、--tool 选的工具
  state.json                   账本
  team-repo/                   团队仓库的克隆
```

## 报错 {#errors}

退出码都是 `2`。`--json` 时在 `error.code` 里；`check`、`info` 里某条子命令自己出错时，在那一条的 `error.code` 里，其他的照常给出结果。

| code                                                      | 什么时候                                                                                                                                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNKNOWN_COMMAND`                                         | 没有这个命令（会提示相近的）                                                                                                                                                                               |
| `UNKNOWN_SUBCOMMAND`                                      | 命令下面没有这个子命令（会提示相近的，列出所有子命令）                                                                                                                                                     |
| `MISSING_SUBCOMMAND`                                      | 命令带子命令、没有默认的那条，却没写子命令                                                                                                                                                                 |
| `OPTION_BEFORE_SUBCOMMAND`                                | 每次只执行一条的命令，参数写在了子命令名前面；报错里给出改好的命令                                                                                                                                         |
| `UNKNOWN_OPTION` 等                                       | 参数写错：不认识、缺值、缺必填的、值不对                                                                                                                                                                   |
| `CONFIG_LOAD_FAILED`、`CONFIG_INVALID`                    | `ruleo.config.ts` 加载失败或形状不对                                                                                                                                                                        |
| `SUBCOMMAND_CONFLICT`、`SUBCOMMAND_TARGET_INVALID`        | 插件往命令里加的子命令重名；要加进去的命令不存在，或者不收别的插件加的                                                                                                                                     |
| `AFFECTED_NOT_GIT`                                        | 用了 `--changed`，但不在 git 仓库里、还没有提交，或没装 git                                                                                                                                                |
| `AFFECTED_NO_BASE`                                        | 用了 `--changed`，但找不到主分支，或当前分支和它没有共同的提交                                                                                                                                             |
| `CHECK_TURBO_NOT_FOUND`                                   | 有 `turbo.json` 却没装 turbo                                                                                                                                                                               |
| `CHECK_TURBO_FAILED`                                      | turbo 自己没跑起来（`turbo.json` 写错等），报错里带着 turbo 的输出                                                                                                                                         |
| `CHECK_TOOL_NOT_FOUND`                                    | 要用的命令没装（pnpm）                                                                                                                                                                                     |
| `TURBO_CONFIG_NOT_FOUND`                                  | `turbo-discover`：没找到 `turbo.json`                                                                                                                                                                      |
| `TURBO_NOT_FOUND`、`TURBO_FAILED`                         | `turbo-discover`：没装 turbo、turbo 自己报错                                                                                                                                                               |
| `TURBO_DISCOVER_SETTINGS`                                 | `package.json` 的 `turboDiscover` 字段写错                                                                                                                                                                 |
| `INFO_DEPCRUISE_CONFIG_FAILED`                            | `info layers`：包的 `.dependency-cruiser.*` 加载时出错                                                                                                                                                     |
| `INFO_DEPCRUISE_OUTDATED`                                 | `info layers`：装的 `@ruleo/depcruise-config` 还没有 `describeConfig`                                                                                                                                       |
| `INFO_DEPCRUISE_MISMATCH`                                 | `info layers`：`@ruleo/cli` 和 `@ruleo/depcruise-config` 的版本对不上                                                                                                                                        |
| `INFO_DEPCRUISE_BROKEN`                                   | `info layers`：装的 `@ruleo/depcruise-config` 加载不了，重新安装依赖                                                                                                                                        |
| `RUN_UNKNOWN_PACKAGE`                                     | `run`：没有这个包（会提示相近的）                                                                                                                                                                          |
| `RUN_UNKNOWN_SCRIPT`                                      | `run`：包里没有这个脚本，报错里列出能运行的                                                                                                                                                                |
| `RUN_NO_TERMINAL`                                         | `run`：没有终端（CI、agent、管道），又没写全包和脚本                                                                                                                                                       |
| `RUN_JSON_WITH_SCRIPT`                                    | `run`：`--json` 和脚本名一起写了                                                                                                                                                                           |
| `RUN_PNPM_NOT_FOUND`                                      | `run`：没装 pnpm                                                                                                                                                                                           |
| `AI_ALREADY_INITIALIZED`                                  | `ai init`：已经接入过，要换仓库加 `--force`                                                                                                                                                                |
| `AI_CLONE_FAILED`                                         | `ai init`：团队仓库克隆不下来                                                                                                                                                                              |
| `AI_TEAM_INVALID`                                         | `ai`：团队仓库的内容写错了，报错里列出全部问题                                                                                                                                                             |
| `AI_NOT_INITIALIZED`                                      | `ai`：还没有 `init`                                                                                                                                                                                        |
| `AI_TEAM_REPO_MISSING`                                    | `ai`：`~/.ruleo/ai/` 下团队仓库的克隆不见了，重新 `init --force`                                                                                                                                            |
| `AI_STATE_BROKEN`                                         | `ai`：`~/.ruleo/ai/` 下的配置或账本读不出来                                                                                                                                                                 |
| `AI_GIT_NOT_FOUND`                                        | `ai`：没装 git                                                                                                                                                                                             |
| `GENERATE_NO_SOURCE`                                      | `generate`：没有配置模板仓库，也没写 `--source`                                                                                                                                                            |
| `GENERATE_FETCH_FAILED`                                   | `generate`：拉取模板仓库失败                                                                                                                                                                               |
| `GENERATE_CONFIG_INVALID`                                 | `generate`：`generate.names` 和模板仓库对不上                                                                                                                                                              |
| `GENERATE_MANIFEST_INVALID`                               | `generate`：模板仓库的 `generators.json` 缺失或写错                                                                                                                                                        |
| `GENERATE_TEMPLATE_INVALID`                               | `generate new`：模板文件写错，如用了没定义的变量                                                                                                                                                           |
| `GENERATE_UNKNOWN_GENERATOR`                              | `generate new`：没有这个生成器                                                                                                                                                                             |
| `GENERATE_INVALID_NAME`                                   | `generate new`：名字不符合规则                                                                                                                                                                             |
| `GENERATE_MALFORMED_SET` 等                               | `generate new`：`--set` 写错：没有 `=`、没有这个选项（`GENERATE_UNKNOWN_OPTION`）、重复（`GENERATE_DUPLICATE_OPTION`）、值不在可选范围里（`GENERATE_INVALID_CHOICE`）、缺必填（`GENERATE_MISSING_OPTION`） |
| `GENERATE_INVALID_PATH`                                   | `generate new`：代入名字和选项后，路径写到了基准目录外面，或两个文件的路径撞上                                                                                                                             |
| `GENERATE_UNKNOWN_PACKAGE`、`GENERATE_NO_PACKAGE`         | `generate new`：没有这个包；没写 `--package` 又认不出写到哪个包                                                                                                                                            |
| `GENERATE_PACKAGE_UNUSED`                                 | `generate new`：写到仓库根目录的生成器不接受 `--package`                                                                                                                                                   |
| `GENERATE_NO_FRAMEWORK`、`GENERATE_FRAMEWORK_UNSUPPORTED` | `generate new`：认不出目标包的框架；生成器没有这个框架的版本                                                                                                                                               |
| `GENERATE_WRITE_FAILED`                                   | `generate new`：写文件失败（权限、磁盘空间）                                                                                                                                                               |
| `GENERATE_PATCH_BINARY`                                   | `generate new --patch`：要生成的文件里有二进制文件，放不进补丁                                                                                                                                             |
| `PLUGIN_CRASHED` 等 `PLUGIN_*`                            | 插件出错了：修复插件，或从 `ruleo.config.ts` 里去掉它                                                                                                                                                       |

内核的 code 在 `packages/cli/src/core/errors.ts` 的 `ERROR_KINDS` 里，插件自己的（`CHECK_*`、`TURBO_*`、`INFO_*`、`RUN_*`、`GENERATE_*`、`AI_*`）在各插件里。
