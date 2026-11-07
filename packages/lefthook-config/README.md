# @ruleo/lefthook-config

共享的 Git hooks 配置（[lefthook](https://lefthook.dev)）。每条规则一个文件，只做一件事，由入口 `lefthook.yml` 按顺序组合；有判定逻辑的规则调用 `scripts/` 下的同名脚本。

## 使用

1. 安装依赖：

   ```sh
   pnpm add -D lefthook @ruleo/lefthook-config secretlint @secretlint/secretlint-rule-preset-recommend
   ```

   再按项目实际使用的工具安装 `oxlint`、`eslint`、`prettier`（装了哪个就跑哪个，见「lint、格式化与密钥扫描工具」）。

2. 在仓库根目录的 `lefthook.yml` 中引用入口：

   ```yaml
   extends:
     - node_modules/@ruleo/lefthook-config/lefthook.yml
   ```

3. 安装 hooks：`pnpm exec lefthook install`（或在 `package.json` 加 `"prepare": "lefthook install"`）

## 文件说明

| 规则（`rules/*.yml`）  | hook       | 做什么                                                                           | 判定逻辑                          | 会改文件 |
| ---------------------- | ---------- | -------------------------------------------------------------------------------- | --------------------------------- | -------- |
| `forbidden-files`      | pre-commit | 禁止提交 `.env*`（`.env.example` 除外）和 `dist/`                                | `scripts/forbidden-files.sh`      | 否       |
| `secrets`              | pre-commit | secretlint 扫描密钥、令牌（规则集 `rules/secretlint.json`）                      | `scripts/secrets.sh`              | 否       |
| `no-only-tests`        | pre-commit | 禁止测试中残留 `describe/it/test.only`                                           | `scripts/no-only-tests.sh`        | 否       |
| `risky-changes`        | pre-commit | 标记可能在绕过检查的改动，agent 提交时需人工确认（见下文）                       | `scripts/risky-changes.sh`        | 否       |
| `risky-paths`          | pre-commit | 改动了关键配置（lint、tsconfig、hooks 等，按 glob 匹配），agent 提交时需人工确认 | `scripts/risky-changes.sh`        | 否       |
| `lockfile`             | pre-commit | 改了 `package.json` 时确认 `pnpm-lock.yaml` 已更新                               | 内联命令                          | 否       |
| `oxlint`               | pre-commit | `oxlint --fix` 检查并修复暂存的脚本文件，结果重新暂存                            | `scripts/oxlint.sh`               | 是       |
| `eslint`               | pre-commit | `eslint --fix` 检查并修复暂存的脚本文件，结果重新暂存                            | `scripts/eslint.sh`               | 是       |
| `format`               | pre-commit | `prettier --write` 格式化暂存文件，结果重新暂存                                  | `scripts/format.sh`               | 是       |
| `conventional-commits` | commit-msg | 第一行符合 Conventional Commits                                                  | `scripts/conventional-commits.sh` | 否       |
| `commit-body`          | commit-msg | 正文只能是「- 」列表、最多 5 条，标题下空一行；简单改动只写标题                  | `scripts/commit-body.sh`          | 否       |
| `commit-no-co-author`  | commit-msg | 不加 `Co-Authored-By` 等署名行                                                   | `scripts/commit-no-co-author.sh`  | 否       |
| `verify`               | pre-push   | 跑 `pnpm verify`（使用方需提供该脚本）                                           | 内联命令                          | 否       |

其他文件：

- `lefthook.yml`：入口，pre-commit 顺序执行 + 按上表顺序引入规则；输出保持默认（给人看）
- `scripts/commit-message.sh`：commit-msg 脚本共用的函数，读取提交信息时去掉注释行和 `git commit -v` 附带的 diff
- `scripts/tool.sh`：oxlint、eslint、format 脚本共用的函数，判断项目是否装了某个工具

pre-commit 的规则按上表顺序执行，前面失败就停止：先跑便宜的只读检查，最后才跑会改文件的 lint 和 format。

## yml 与脚本的分工

- **yml 描述「何时、对哪些文件、失败了怎么办」**：`glob`、`skip`、`stage_fixed`、`fail_text` 等 lefthook 的概念
- **脚本描述「怎么判断」**：参数是普通的文件列表或提交信息文件路径，可以脱离 lefthook 单独运行和测试，例如 `sh scripts/no-only-tests.sh a.test.ts`
- 只是调用一个工具的规则（`lockfile`、`verify`）保持内联：包一层脚本只会多一次跳转。secrets、oxlint、eslint、format 虽然也只调用一个工具，但要先判断工具装没装，所以也写成脚本
- 脚本里不使用 lefthook 的参数模板。git 没传某个参数时，lefthook 会原样保留字面量（如 `{2}`）而不是替换成空串，在 yml 里只把 `{staged_files}`、`{1}` 这类一定存在的值传给脚本

## lint、格式化与密钥扫描工具

各项目的工具组合不同，规则按「装了哪个就跑哪个」处理。工具从仓库根目录的 `node_modules/.bin` 调用（不经过 `pnpm exec`），所以要装在根目录。

**没装某个工具时**（`scripts/tool.sh`，适用于 secretlint、oxlint、ESLint、Prettier）：

| 情况                                                       | 处理                                |
| ---------------------------------------------------------- | ----------------------------------- |
| 已安装                                                     | 正常执行                            |
| 没装，但根目录 `package.json` 里出现了它、或有它的配置文件 | **报错**：多半是忘了 `pnpm install` |
| 没装，也没有使用迹象                                       | 打印「项目未使用 xxx，跳过」，通过  |

不直接静默跳过：agent 的环境没装依赖时，静默跳过等于检查全部失效，而它不会察觉。

**oxlint 和 ESLint 都装了时**：两个都跑，oxlint 在前。

- oxlint 快，能自动修的先修掉；ESLint 补上 oxlint 不支持的规则（如 perfectionist、部分 React 规则、`no-restricted-syntax`）
- ESLint 应关闭 oxlint 已执行的规则（`eslint-plugin-oxlint`，或本仓库 `@ruleo/eslint-config` 的做法），否则同一问题报两次
- ESLint 太慢（如大量类型感知规则）时，在使用方用 `exclude_tags: [eslint]` 关闭，交给 pre-push / CI。`exclude_tags: [lint]` 同时关闭两者
- ESLint 需要 9+（flat config），从仓库根目录运行，每个文件使用离它最近的 `eslint.config.*`（ESLint 10 默认如此；ESLint 9 在 monorepo 里每个包各有配置时需要 `--flag v10_config_lookup_from_file`）。往上找不到配置的文件会让 ESLint 直接报错退出，脚本会先把它们过滤掉
- ESLint 开了缓存（`node_modules/.cache/eslint-lefthook/`）

## 测试

`pnpm --filter @ruleo/lefthook-config test`（随 `pnpm verify` 运行）。每个测试建一个临时 git 仓库模拟使用方：本包软链到 `node_modules/@ruleo/lefthook-config`，只放入指定的工具，用真实的 lefthook 安装 hooks。环境变量由测试控制（不继承会话里的 `LEFTHOOK_*`、用户的全局 git 配置；locale 固定为 UTF-8，与开发者的常见环境一致）。

| 层       | 文件                   | 检查什么                                                                                                                                                         |
| -------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 配置   | `test/config.test.ts`  | 入口通过 `lefthook validate`、合并后的 job 顺序、每条规则 job 名 = tag = 文件名且有 `fail_text`、引用的文件都存在、README 列出了每条规则、每条规则都有端到端用例 |
| 2 脚本   | `test/scripts.test.ts` | 直接运行 `scripts/*.sh`，按表格覆盖判定边界；静态检查（`sh -n`、LF、只用 POSIX sh、变量紧挨中文要加花括号）                                                      |
| 3 端到端 | `test/e2e.test.ts`     | 真实的 `git commit` / `git push`：各规则拦下或放行、修复结果进入提交、未暂存的改动不被带入、没装工具时跳过、人 / agent 两种行为、approve 流程                    |

- 测试并发执行（一次端到端提交约 3 秒），临时仓库统一建在系统临时目录下，结束后删除
- 改了规则的行为：先在对应层加用例（新规则至少一个「拦下」和一个「放行」的端到端用例），再改实现
- 新增规则文件后，第 1 层会检查：入口和 README 是否同步、命名约定、`test/e2e.test.ts` 里是否有这条规则的用例（端到端用例要用 `failedJob(规则名)` 断言是哪条规则拦下的，只断言「失败了」不够）

## Windows

- git 在 Windows 上用 Git for Windows 自带的 `sh` 执行 hook，lefthook 2.x 也用 `sh` 执行 `run`，同时带上它自带的 `grep`、`sed`、`awk` 等 GNU 工具，所以脚本只用 POSIX sh 和这些工具，不用 bash 专有语法
- 脚本都用 `sh <路径>` 调用，不依赖可执行权限位
- 变量紧挨中文时要加花括号（`${tool}，`）：UTF-8 locale 下（开发者的常见环境），macOS 自带的 bash 3.2 会把中文字符当成变量名的一部分，报 unbound variable；`C` locale 下反而正常，所以只在 C 下测试发现不了
- **脚本必须是 LF 换行**：`core.autocrlf=true` 时 git 会把它们检出成 CRLF，`sh` 执行时报 `$'\r': command not found`。使用方（尤其是以源码引用本包的 monorepo）在 `.gitattributes` 中加 `*.sh text eol=lf`；从 npm 安装的包不经过 git 检出，不受影响
- 目前只在 macOS 上测试过

## 输出

入口设置了 `output: [failure]`：全部通过时什么都不输出；失败时只输出失败的 job，先是它自己的输出，然后是 `<符号> <job>: <fail_text>`。人、Git 客户端、AI agent 用同一份：

- **Git 客户端的弹窗只显示第一行**：VS Code 的 Git 扩展提交失败时，弹窗只显示错误输出的第一个非空行。所以 `scripts/` 里的脚本都保证**失败时第一行是一句完整的说明**（如「不要提交环境变量文件或构建产物：.env」），lint 工具的输出前也会先加一行说明（`tool.sh` 的 `run_tool`）。默认输出的第一行是带颜色码的标题框，弹窗里只能看到乱码
- **不带颜色码**：非终端环境（Git 客户端、AI agent）下，这样的输出没有颜色码，不需要另给 agent 一份配置
- **不输出 summary**：commit-msg 失败时，前面已经通过的 pre-commit 会先打印一段 summary，占掉弹窗的第一行
- 代价：成功的 job 的输出看不到，例如人提交时 `risky-changes` 的提示、「项目未使用 xxx，跳过」。想看完整输出：设置环境变量 `LEFTHOOK_OUTPUT=meta,summary,success,failure,execution_out`，或写在个人的 `lefthook-local.yml` 里。在使用方的 `lefthook.yml` 里覆盖不了：被 extends 的文件优先级更高

## AI agent

**不需要往 CLAUDE.md 等提示词文件里注入任何内容。** 每条规则的 `fail_text` 就是给 agent 的说明：被拦下时，agent 读报错就知道怎么改。规则和说明写在同一个文件里，换任何 agent 工具都适用。代价是需要判断的要求（如「简单改动只写一行标题」）hook 查不了，agent 第一次被拦下时才会看到。

**自动识别 agent**：规则（目前只有 `risky-changes`）按下面的顺序判断提交者是不是 agent，使用方不需要配置：

| 环境变量         | 含义                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------- |
| `LEFTHOOK_AGENT` | 手动指定：`1` = agent，`0` = 人（例如在 Claude Code 里用 `!` 前缀亲自提交时设为 `0`） |
| `AI_AGENT`       | agent 工具自动设置（Claude Code 会设置；其他工具未验证）                              |
| `CLAUDECODE`     | Claude Code 自动设置                                                                  |

**可选：禁止跳过 hooks**。hook 挡不住 `git commit --no-verify`、`LEFTHOOK=0`，agent 被拦下后可能这样绕过。只能在 agent 的权限里禁止（Claude Code 写在 `.claude/settings.json`），例如 `"permissions": { "deny": ["Bash(git commit --no-verify:*)", "Bash(sh node_modules/@ruleo/lefthook-config/scripts/risky-changes.sh approve:*)"] }`

行为上的区分用环境变量，而不是另给 agent 一份叠加 `exclude_tags` 的配置：被 extends 的配置会覆盖使用方自己写的 `exclude_tags`。

## 风险改动（risky-changes / risky-paths）

agent 被检查拦住时，常见的「捷径」是压掉检查本身。这类改动最需要人看，又最容易淹没在大 diff 里，所以单独列出来。分两条规则：

- **`risky-changes`**（看改动的内容）：新增行里有 `eslint-disable` / `oxlint-disable`、`@ts-ignore` / `@ts-expect-error` / `@ts-nocheck`、覆盖率 ignore、测试 `.skip` / `.todo` / `xit`；删除了测试文件
- **`risky-paths`**（看改动的路径，用 lefthook 的 `glob` 匹配）：`eslint.config.*`、`.oxlintrc.json`、`tsconfig*.json`、`.dependency-cruiser.*`、`lefthook*.yml`、`.claude/settings*.json`、`__snapshots__/`

行为：

- **人提交**：只打印清单，不阻断
- **agent 提交**：阻断，`fail_text` 要求它先尝试去掉，去不掉就把清单和理由交给用户
- **人工确认**：用户看过暂存的改动后运行 `sh node_modules/@ruleo/lefthook-config/scripts/risky-changes.sh approve`（会先列出 `git diff --cached --stat`；Claude Code 里可以加 `! ` 前缀直接运行），agent 再提交即可通过。确认绑定当前暂存区内容的 hash，暂存区再有任何变化就失效；一次确认对上面两条规则和使用方自己的关键路径 job 都有效。建议在 agent 的权限里禁止它自己运行 `approve`（本仓库见 `.claude/settings.json` 的 `permissions.deny`）

**加项目特有的关键路径**：在使用方的 `lefthook.yml` 里另写一个 job，`run` 照抄 `rules/risky-paths.yml`（覆盖不了共享规则的 `glob`：被 extends 的文件优先级更高）。使用方的 job 排在共享规则之前，满足下面的顺序要求：

```yaml
pre-commit:
  jobs:
    - name: risky-paths-local
      glob:
        - 'packages/eslint-config/src/**'
        - 'packages/lefthook-config/{lefthook.yml,rules/**,scripts/**}'
      run: sh node_modules/@ruleo/lefthook-config/scripts/risky-changes.sh paths {staged_files}
      fail_text: '需要人工确认：…（参考 rules/risky-paths.yml）'
```

- glob 写法：lefthook 默认的匹配器里，`**/x` 匹配不到根目录的 `x`，`*` 会跨目录，根目录和子目录都要匹配时写成 `{x,**/x}`
- 限制：lefthook 的文件列表不含已删除的文件，**删除**关键路径下的文件检查不出来（删除测试文件由 `risky-changes` 直接查 git，不受影响）

这两条规则必须排在 lint、format 之前：它们会改暂存区，人工确认就对不上了。

## 定制

- **关闭某条规则**：每条规则都带一个与文件同名的 tag，在使用方按 hook 关闭：

  ```yaml
  pre-commit:
    exclude_tags: [no-only-tests]
  commit-msg:
    exclude_tags: [commit-no-co-author]
  ```

- **排除文件**：在使用方用 hook 级别的 `exclude`，对该 hook 的所有规则生效（`risky-changes` 的内容检查也遵守它；关键路径、删除测试两项检查看的是全部暂存文件）
- **加仓库特有的规则**：直接在使用方的 `jobs` 里写，它们会排在共享规则之前执行
- **不要**在使用方写只有部分字段的同名 job 来覆盖共享规则：运行时能合并，但过不了 `lefthook validate`

## 编写规则的注意事项

- `extends` 中的路径相对于**仓库根目录**，不是相对于当前文件；写错时 lefthook 会静默忽略，所以入口里写的是 `node_modules/@ruleo/lefthook-config/rules/...`
- 新增规则：在 `rules/` 下新建文件（开头注释说明做什么、依赖什么），job 的 `name` 和 `tags` 与文件名一致，写清楚 `fail_text`（告诉 agent 下一步怎么修），再加到入口的 `extends` 和上面的表格里
- 有判定逻辑时写成 `scripts/<规则名>.sh`：开头注释说明用法和参数，`set -eu`，只用 POSIX sh；**失败时第一行是一句完整的说明**（Git 客户端的弹窗只显示这一行，端到端测试用 `firstLine` 检查），后面再列具体哪里不符合（文件、行号、当前内容），`fail_text` 说怎么修
- 调试：`pnpm exec lefthook dump` 查看合并结果；`pnpm exec lefthook run <hook> --no-auto-install` 手动触发（不加该参数会顺带安装 hooks）
