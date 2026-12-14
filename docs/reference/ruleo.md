# ruleo 的命令

`ruleo` 来自 `@ruleo/cli`，装成 devDependency，用 `pnpm ruleo <命令>` 调用；`package.json` 的脚本里直接写 `ruleo <命令>`。怎么用见 [指南：ruleo](/guide/ruleo)，这一页按条目查。

```
用法：pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]

命令：
  check               跑所有检查单项，汇总结果（check）
    check.typecheck   类型检查：各包的 typecheck 脚本（check）
    check.lint        lint：各包的 lint 脚本（check）
    check.depcheck    依赖方向和依赖卫生：各包的 depcheck 脚本（check）
    check.knip        没人用的文件、导出和依赖：根目录的 knip 脚本（check）
    check.test        测试：各包的 test 脚本（check）
    check.turbo       turbo 里声明的任务，配置和脚本实际做的事对得上（turbo-discover）
  turbo-discover      扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了（turbo-discover）

全局参数：
  -h, --help          查看用法
  --json              输出 JSON（报错也是）
  --patch             只输出各项给出的改法（git diff）
  --debug             在 stderr 打印每一步做了什么、花了多久，报错带堆栈

运行 pnpm ruleo <命令> --help 查看命令的参数。
```

命令的用法以 `--help` 为准；`pnpm ruleo --help --json` 输出结构化的命令列表（每条命令的参数、单项和来自哪个插件）。

## 所有命令共用的约定 {#conventions}

语法是 `pnpm ruleo [全局参数] <命令> [参数]`。全局参数写在命令名前后都行，命令自己的参数写在命令名后面。

| 全局参数       | 作用                                                                              |
| -------------- | --------------------------------------------------------------------------------- |
| `--json`       | stdout 上只有一份 JSON，报错也是                                                  |
| `--patch`      | stdout 上只有各项给出的改法（git diff），可以交给 `git apply`                     |
| `--debug`      | 在 stderr 打印每一步做了什么、花了多久，报错带原因和堆栈；也可以设 `RULEO_DEBUG=1` |
| `--help`、`-h` | 帮助，不执行                                                                      |

| 退出码 | 意思                                                           |
| ------ | -------------------------------------------------------------- |
| `0`    | 通过                                                           |
| `1`    | 发现了问题（有单项没通过）                                     |
| `2`    | 命令本身出错：参数写错、配置写错、工具没装、某个单项自己出错了 |

- 结果只写到 stdout，整个运行写一次；日志和调试信息写到 stderr
- 没有接着终端时不提问，缺参数直接报错
- 报错的第一行是一句完整的改法；`--json` 时报错是 `{ "ok": false, "error": { "code", "kind", "message" } }`，`code` 是稳定的

## check {#check}

```
用法：pnpm ruleo check [单项...] [--changed] [--json] [--patch] [--debug]
```

| 参数        | 作用                                                                       |
| ----------- | -------------------------------------------------------------------------- |
| `[单项...]` | 只跑写了名字的单项，短名（`lint`）和全名（`check.lint`）都行；不写就全部跑 |
| `--changed` | 只查这次改动影响到的包，规则见 [下面](#changed)                            |

### 单项 {#check-items}

| 单项              | 来自           | 跑什么                                           | 跳过的情况                                                                         |
| ----------------- | -------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `check.typecheck` | check          | 各包的 `typecheck` 脚本                          | 没有包有这个脚本                                                                   |
| `check.lint`      | check          | 各包的 `lint` 脚本                               | 同上                                                                               |
| `check.depcheck`  | check          | 各包的 `depcheck` 脚本                           | 同上                                                                               |
| `check.knip`      | check          | 根目录的 `knip` 脚本，只跑一次                   | 根目录没有这个脚本；`--changed` 时没有包受影响                                     |
| `check.test`      | check          | 各包的 `test` 脚本                               | 没有包有这个脚本                                                                   |
| `check.turbo`     | turbo-discover | 和 `pnpm ruleo turbo-discover --check` 同一套判断 | 没有 `turbo.json`；`--changed` 时改动没碰 `package.json`、`turbo.json`、`tsconfig` |

脚本怎么运行：

| 项目                                 | 做法                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------- |
| 根目录有 `turbo.json`（或 `.jsonc`） | `turbo run <脚本>`，没变的包命中缓存；`--changed` 时用 `--filter` 选包 |
| 有 `turbo.json`，但没声明这个任务    | 改成下面的逐包运行                                                     |
| 没有 turbo                           | 在每个有这个脚本的包里 `pnpm run <脚本>`，同时最多 4 个包              |

- monorepo 的根目录不算一个包，它的同名脚本不跑。例外：没有 turbo，而且根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包（根目录本身是应用）
- 不是 monorepo 时，跑的就是根目录这一个包的脚本
- 内置的单项一个接一个跑，所以排在后面的单项，`durationMs` 里包含等前面的时间

### --changed 的范围 {#changed}

| 问题                 | 规则                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------- |
| 改动                 | 当前分支从主分支分叉之后的全部改动：分支上的提交、未提交的改动（暂存和未暂存）、未跟踪的文件 |
| 主分支               | `origin/HEAD`（远端的默认分支），其次本地和远端的 `main`、`master`                           |
| 影响到的包           | 改动的文件所在的包，加上依赖它们的包（`workspace:` 依赖，一层一层往外）                      |
| 不属于任何子包的文件 | 改了就算所有包受影响；只有 `*.md` 例外                                                       |
| 删除、改名           | 删除的文件也算改动；改名按「删除 + 新增」算，两边所在的包都受影响                            |

### 输出 {#check-output}

文字输出里每个单项一行状态，后面是它的问题和正文：

```
✗ check.typecheck（check）
  - 按下面的输出修复 根目录（my-app）的 typecheck 报错。
  根目录（my-app）：
    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
```

| 开头 | 意思                                                         |
| ---- | ------------------------------------------------------------ |
| `✓`  | 通过，或跳过（下一行写了原因）                               |
| `✗`  | 发现了问题                                                   |
| `!`  | 这个单项自己出错了（工具没装、turbo 跑不起来），其他单项照常 |

### --json 的字段 {#check-json}

```json
{
  "ok": false,
  "items": [
    {
      "name": "check.typecheck",
      "plugin": "check",
      "status": "issues",
      "durationMs": 568,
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

| 字段                    | 含义                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `ok`                    | 所有单项都通过                                                                          |
| `items[].name`          | 单项的全名                                                                              |
| `items[].plugin`        | 来自哪个插件                                                                            |
| `items[].status`        | `ok` 通过、`issues` 发现问题、`error` 这个单项自己出错了（此时带 `error`，没有 `data`） |
| `items[].durationMs`    | 耗时（毫秒），包含排队等前面单项的时间                                                  |
| `items[].issues`        | 每个出错的包一条                                                                        |
| `items[].data.script`   | 跑的是哪个脚本                                                                          |
| `items[].data.runner`   | `turbo` 或 `pnpm`：这次是怎么跑的                                                       |
| `items[].data.packages` | 查了哪些包：`name`、`dir`（相对仓库根目录，根目录是 `.`）、`ok`，失败的带 `output`      |
| `items[].data.skipped`  | 跳过时才有，写着原因                                                                    |

现在的 `issues` 是每个包一条，问题的细节在 `output` 里，是工具的原始输出。以后会解析成每个问题一条（文件、行号、规则名）。

`check.turbo` 的 `data` 是 `turbo-discover` 的完整结果，见 [下面](#turbo-discover)。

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

## 报错 {#errors}

退出码都是 `2`。`--json` 时在 `error.code` 里；发生在某个单项里时，在那个单项的 `error.code` 里，其他单项照常给出结果。

| code                                   | 什么时候                                                           |
| -------------------------------------- | ------------------------------------------------------------------ |
| `UNKNOWN_COMMAND`                      | 没有这个命令（会提示相近的）                                       |
| `UNKNOWN_ITEM`                         | 组命令里没有这个单项                                               |
| `UNKNOWN_OPTION` 等                    | 参数写错：不认识、缺值、缺必填的、值不对                           |
| `CONFIG_LOAD_FAILED`、`CONFIG_INVALID` | `ruleo.config.ts` 加载失败或形状不对                                |
| `AFFECTED_NOT_GIT`                     | 用了 `--changed`，但不在 git 仓库里、还没有提交，或没装 git        |
| `AFFECTED_NO_BASE`                     | 用了 `--changed`，但找不到主分支，或当前分支和它没有共同的提交     |
| `CHECK_TURBO_NOT_FOUND`                | 有 `turbo.json` 却没装 turbo                                       |
| `CHECK_TURBO_FAILED`                   | turbo 自己没跑起来（`turbo.json` 写错等），报错里带着 turbo 的输出 |
| `CHECK_TOOL_NOT_FOUND`                 | 要用的命令没装（pnpm）                                             |
| `TURBO_CONFIG_NOT_FOUND`               | `turbo-discover`：没找到 `turbo.json`                              |
| `TURBO_NOT_FOUND`、`TURBO_FAILED`      | `turbo-discover`：没装 turbo、turbo 自己报错                       |
| `TURBO_DISCOVER_SETTINGS`              | `package.json` 的 `turboDiscover` 字段写错                         |
| `PLUGIN_CRASHED` 等 `PLUGIN_*`         | 插件出错了：修复插件，或从 `ruleo.config.ts` 里去掉它               |

全部的 code 在 `packages/cli/src/core/errors.ts` 的 `ERROR_KINDS` 里。
