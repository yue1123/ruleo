# 编写与测试规则

这篇面向要新增或修改 `@ruleo/lefthook-config` 规则的人。只是在项目里使用的话，不需要读这篇。

动手之前建议先读 [工作原理](/design/git-hooks/how-it-works)（规则的执行顺序）和 [设计理念](/design/git-hooks/principles)（规则该放在 glob、lint 还是脚本里）。

## 在源码仓库里开发

`@ruleo/lefthook-config` 在 ruleo 仓库的 `configs/lefthook-config/` 下开发，使用方从 npm 安装它。ruleo 仓库自己也接入了这套 hooks，方式和使用方一样，区别只是包来自 workspace 链接而不是 npm：

- 根目录 `lefthook.yml` 用 `extends` 引用 `node_modules/@ruleo/lefthook-config/lefthook.yml`，另外只排除了故意违规的 `configs/eslint-config/test/fixtures/**`。本仓库特有的规则也写在这里，写法和使用方一样（见 [配置与定制](/guide/git-hooks/configuration)）；第 1 层测试会对它跑一次 `lefthook validate`
- 根 `package.json` 的 `prepare` 会在 `pnpm install` 后安装 hooks。所以改了规则后，下一次提交就会用上新规则，相当于自己先当一回使用方
- 根目录 `.gitattributes` 固定 `*.sh` 为 LF：Windows 上 `core.autocrlf=true` 会把脚本检出成 CRLF，`sh` 执行时报 `$'\r': command not found`。从 npm 安装的包不经过 git 检出，使用方不受影响

## 目录结构

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    filenameIcons:
      lefthook.yml: webhook
      config.test.ts: flask
      scripts.test.ts: flask
      e2e.test.ts: flask
    extensionIcons:
      .yml: file-settings
      .ts: file-type-ts
      .sh: terminal-2
      .json: json
---
treeView-beta
configs/lefthook-config/
├── lefthook.yml ## 入口：全局设置 + 按顺序 extends 每条规则
├── src/
│   ├── pre-commit/ ## 挂在 pre-commit 的规则，一条一个文件
│   ├── commit-msg/ ## 挂在 commit-msg 的规则
│   ├── pre-push/ ## 挂在 pre-push 的规则
│   ├── scripts/ ## 判定逻辑「规则名」.sh，以及共用的 tool.sh、commit-message.sh
│   └── config/ ## 规则用到的配置（secretlint.json）
└── test/
    ├── config.test.ts ## 第 1 层：配置结构
    ├── scripts.test.ts ## 第 2 层：脚本
    └── e2e.test.ts ## 第 3 层：端到端
```

`src/scripts/` 里有两个被其他脚本 `.` 导入的函数库，不对应规则：

- `tool.sh`：判断项目是否装了某个工具（`require_tool`）、执行它（`run_tool`）、判断文件是不是压缩产物（`is_minified`）
- `commit-message.sh`：读取提交信息，去掉注释行和 `git commit -v` 附带的 diff

本包 `devDependencies` 里的 oxlint、ESLint、stylelint、Prettier、secretlint、turbo 只给测试用，使用方要自己安装。

## 新增一条规则

1. 先写用例：至少一个「拦下」和一个「放行」的端到端用例（见下文）
2. 新建规则文件 `src/<hook>/<规则名>.yml`：
   - 目录名必须等于规则挂的 hook。新增 hook 时，把它加到 `test/config.test.ts` 的 `HOOKS` 里
   - 开头注释说明做什么、依赖什么
   - job 的 `name` 和 `tags` 都等于文件名
   - 写清楚 `fail_text`：告诉人和 agent 下一步执行什么
3. 有判定逻辑时写成 `src/scripts/<规则名>.sh`（见下文的脚本约定）
4. 加到入口 `lefthook.yml` 的 `extends`，位置就是执行顺序（见 [工作原理](/design/git-hooks/how-it-works#order)）
5. 加到包的 README 的规则表格
6. 运行 `pnpm --filter @ruleo/lefthook-config test`

本地 hooks 只查这次提交的增量（暂存的文件、受影响的包、要推送的提交），不要往里加慢的检查，pre-push 尤其如此；完整检查靠 `pnpm verify` 和远端 CI。

第 1 层测试会检查第 2～5 步有没有漏：命名约定、入口和 README 是否同步、是否有端到端用例。它只看 `test/e2e.test.ts` 里有没有出现规则名，分不出「拦下」和「放行」，两种用例都要有还得自己留意。

::: warning extends 的路径
`extends` 中的路径相对于**仓库根目录**，不是相对于当前文件；写错时 lefthook 会静默忽略。所以入口里写的是 `node_modules/@ruleo/lefthook-config/src/pre-commit/...`。
:::

::: tip 新增的规则挂在新的 hook 上时
使用方升级后要重新执行一次 `lefthook install`（`prepare` 会做），`.git/hooks` 里才有这个 hook。
:::

## 脚本约定

- 开头注释说明用法和参数；`set -eu`
- 只用 POSIX sh：Windows 上由 Git for Windows 自带的 sh 执行，不能用 bash 专有语法。它自带的 `grep`、`sed`、`awk` 等 GNU 工具可以用
- 失败时第一行是一句完整的说明，因为 Git 客户端的弹窗只显示这一行（端到端测试用 `firstLine` 检查，每个脚本的断言要自己写，漏了不会有测试提醒）。后面再列具体哪里不符合（文件、行号、当前内容），`fail_text` 说怎么修
- 用 `sh <路径>` 调用，不依赖可执行权限位
- 用 LF 换行：CRLF 的脚本在 sh 里会报 `$'\r': command not found`
- 变量紧挨中文时加花括号（`${tool}，`）：UTF-8 locale 下，macOS 自带的 bash 3.2 会把中文字符当成变量名的一部分，报 unbound variable。C locale 下反而正常，所以只在 C 下测试发现不了
- 参数只传 `{staged_files}`、`{1}` 这类一定存在的值；不要依赖可能缺失的参数模板
- 调用外部工具时，先用 `tool.sh` 的 `require_tool` 判断装没装，再用 `run_tool` 执行（它负责失败时先打印一行说明）

## 识别 agent 的环境变量 {#agent-variables}

清单有三份，要一起改：`src/scripts/risky-paths.sh` 的 `is_agent`、本包 `test/helpers.ts` 的 `AGENT_VARIABLES`（测试靠它清掉当前会话的标识）、`@ruleo/cli` 的 `packages/cli/src/core/io.ts`。后两份各有一条测试拿它和脚本对照，漏改会失败。

测试查不了的是来源：新加一个变量，要有官方文档或源码能证明「agent 运行命令时有、人在同一个终端里自己敲命令时没有」，把链接写进 `io.ts` 的注释和 [怎么知道提交者是 agent](/guide/git-hooks/ai-agents#detect) 的表里；查过不能用的也记在那一页。

## 测试

```sh
pnpm --filter @ruleo/lefthook-config test
```

随 `pnpm verify` 一起运行。远端 CI 跑的也是 `pnpm verify`。测试并发执行，一次端到端提交约 3 秒，整套约 25 秒；Turborepo 缓存命中时不重跑。

### 为什么一直测到端到端

hooks 的问题大多出在各部分拼接的地方，比如：

- `extends` 合并后的顺序对不对
- 自动修复会不会把没暂存的改动带进提交
- lefthook 的参数模板在某些情况下原样保留了 `{2}`
- 不同终端下的输出格式不同

这些只有真正执行一次 `git commit` 才会发现。以后升级 lefthook，也靠端到端测试确认行为没变。

### 三层测试

| 层       | 文件                   | 检查什么                                                                                                                                    |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 配置   | `test/config.test.ts`  | 入口和本仓库根目录的 `lefthook.yml` 通过 `lefthook validate`、合并后的 job 顺序、命名约定、`fail_text`、README 同步、每条规则都有端到端用例 |
| 2 脚本   | `test/scripts.test.ts` | 直接运行 `src/scripts/*.sh`，用表格覆盖判定的边界情况；静态检查（`sh -n`、LF、POSIX、中文旁的花括号）                                       |
| 3 端到端 | `test/e2e.test.ts`     | 真实的 `git commit`、`git push`：拦下或放行、修复进入提交、人 / agent 两种行为、approve 流程                                                |

端到端用例的临时仓库长这样：

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    filenameIcons:
      lefthook.yml: webhook
    extensionIcons:
      .yml: file-settings
---
treeView-beta
临时仓库/
├── lefthook.yml ## extends 本包的入口
└── node_modules/
    ├── @ruleo/
    │   └── lefthook-config/ ## 软链到本包
    └── .bin/ ## 只放用例需要的工具
```

每个测试建一个临时 git 仓库模拟使用方：本包软链到 `node_modules/@ruleo/lefthook-config`，只放入用例需要的工具，用真实的 lefthook 安装 hooks。环境变量由测试控制，不继承你会话里的 `LEFTHOOK_*` 和全局 git 配置，locale 固定为 UTF-8。临时仓库建在系统临时目录下，测试结束后删除。

`typecheck` 的用例另建一个 pnpm monorepo（`createWorkspace`：b 依赖 a，c 无关），分别走 turbo 和 `pnpm -r`。

端到端用例要断言是哪条规则拦下的（`failedJob(规则名)`）。只断言「失败了」不够，可能是前面另一条规则先失败了。

### 读测试输出

测试结束后会按文件逐个打印每个用例：是否通过、用例数据、对临时仓库做了什么、得到了什么。

```
  ✓ commit-msg 脚本 > feature: x\n
      用例数据：expected: [1,0]，message: "feature: x\n"
      # 新建仓库
      写入 MSG：
        │ feature: x
      $ sh src/scripts/conventional-commits.sh MSG
      → 退出码 1
        [stdout]
        │ 提交信息第一行不符合 Conventional Commits：feature: x
```

失败的用例在最后附上失败原因。这些记录由 `test/helpers.ts` 导出的 `it` 收集，所以测试文件从那里导入 `it`，不从 vitest 导入。用环境变量 `CASE_LOG` 控制打印哪些：`all`（默认）、`failed`、`off`。在 turbo 里运行（`pnpm verify`）时默认只打印失败的。

## 调试

```sh
pnpm exec lefthook dump                                # 合并后的完整配置
pnpm exec lefthook run pre-commit --no-auto-install    # 手动触发 pre-commit
sh configs/lefthook-config/src/scripts/conventional-commits.sh MSG   # 单独运行一个脚本
```

`lefthook run` 不加 `--no-auto-install` 时会顺带把 hooks 装进 `.git/hooks`。
