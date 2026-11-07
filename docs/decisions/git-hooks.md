# Git hooks：lefthook，配置放在共享包

- 状态：试验中
- 日期：2026-11-05

## 背景

`pnpm verify` 是完整检查，但需要每次手动运行。我们希望在提交时就拦下最常见的问题（格式、明显的 lint 错误、不规范的提交信息），同时：

1. 提交要快，不能每次都跑完整的 typecheck + test；
2. hooks 规则和 lint 规则一样只写一份，以后其他仓库也能复用；
3. 主要提交者是 AI agent：CLAUDE.md 里"改完必须跑 xxx"一类的约定只能靠它自觉，hook 把这些约定变成确定会执行的检查。

## 决策

- 用 [lefthook](https://lefthook.dev) 管理 Git hooks，分两层：pre-commit 只看暂存文件、几秒内完成；pre-push 跑完整的 `pnpm verify`
- **共享包** `packages/lefthook-config/`（`@ruleo/lefthook-config`）放通用规则，**每条规则一个文件**（`rules/*.yml`），由入口 `lefthook.yml` 按顺序 `extends` 组合；每个文件做什么见包内的 `README.md`：

  | hook       | 规则文件（= job 名 = tag）                                                                               |
  | ---------- | -------------------------------------------------------------------------------------------------------- |
  | pre-commit | `forbidden-files`、`secrets`、`no-only-tests`、`risky-changes`、`lockfile`、`oxlint`、`eslint`、`format` |
  | commit-msg | `conventional-commits`、`commit-body`、`commit-no-co-author`                                             |
  | pre-push   | `verify`                                                                                                 |

为什么必须在 Git 提交校验中禁止test .only？
主要有四个原因：

1. 防止漏测：避免其他测试用例被跳过。
2. 防止错误提交：开发人员调试时可能忘记删除 .only。
3. 保证 CI 可信度：CI 显示测试通过，不代表所有测试都通过。
4. 降低生产风险：被跳过的测试可能覆盖了重要业务逻辑，导致 Bug 进入生产环境。

- **判定逻辑写成脚本**：有判定逻辑的规则（`forbidden-files`、`no-only-tests`、`risky-changes`、三条 commit-msg 规则，以及要先判断工具是否安装的 `secrets`、`oxlint`、`eslint`、`format`）调用 `scripts/<规则名>.sh`，yml 只描述何时、对哪些文件、失败了怎么办；只调用一个工具的规则（`lockfile`、`verify`）保持内联。脚本只用 POSIX sh，仓库根目录 `.gitattributes` 固定 `*.sh` 为 LF
- **风险改动需要人工确认**（`risky-changes` 看内容：新增 `eslint-disable` / `@ts-ignore` / 测试 `.skip` 等、删除测试文件；`risky-paths` 用 glob 匹配关键配置：lint / tsconfig / hooks 等）：人提交只提示；agent 提交则阻断，直到用户运行 `risky-changes.sh approve` 确认当前暂存区。本仓库特有的关键路径写在根目录 `lefthook.yml` 的 `risky-paths-local` job 里

- **使用方**（根目录 `lefthook.yml`）只引用入口，再放本仓库特有的配置：排除故意违规的 `packages/eslint-config/test/fixtures/**`；`oxlintrc-in-sync` 检查改了规则源后是否跑过 `pnpm lint:sync`
- 不需要某条规则时，使用方在 hook 级别用 `exclude_tags` 按 tag 关闭
- **测试**（`packages/lefthook-config/test/`，随 `pnpm verify` 运行）：在临时 git 仓库里模拟使用方，分三层：配置结构（validate、job 顺序、命名约定）、脚本（直接运行，表格覆盖判定边界 + 静态检查）、端到端（真实的 `git commit` / `git push`，经过 lefthook 和真实的 oxlint、ESLint、Prettier、secretlint）
- **一份输出，适配终端、Git 客户端和 AI agent（2026-11-07 修订，删除了 `agent.yml` / `lefthook-agent.yml` / `LEFTHOOK_CONFIG`）**：入口设置 `output: [failure]`，全部通过时不输出，失败时先输出失败规则自己的说明。脚本保证失败时第一行是一句完整的话。行为上，规则自动识别 agent（`AI_AGENT`、`CLAUDECODE`，可用 `LEFTHOOK_AGENT=1/0` 手动指定），`risky-changes` 对 agent 是阻断
- **不注入提示词**：不往使用方的 CLAUDE.md 等文件写任何内容，规则的 `fail_text` 就是给 agent 的说明
- 每个会失败的 job 都写了 `fail_text`，直接告诉 agent 下一步该执行什么
- **暂未自动安装**：没有加 `prepare: lefthook install` 之类的脚本，pnpm 10 默认也会拦截 lefthook 的 postinstall。需要时手动执行 `pnpm exec lefthook install`

## 原因

- **lefthook 而不是 husky + lint-staged**：一个工具就覆盖了 hooks 管理和"只处理暂存文件"，用 YAML 配置，支持 `extends` 合并，适合做成共享包；Go 写的二进制，启动快
- **pre-commit 不跑 typecheck**：typecheck 需要整个项目，放到 pre-push 的 `pnpm verify`。Turborepo 有缓存，agent 改完代码已经跑过 verify 的话，push 时基本直接命中缓存
- **pre-commit 也跑 ESLint（2026-11-07 修订，原先只跑 oxlint）**：原先认为 ESLint 按包配置、较慢。实测从仓库根目录对跨 3 个包的 6 个文件运行约 1 秒（oxlint 约 0.14 秒），ESLint 10 会为每个文件找最近的 `eslint.config.*`，按包配置也不是障碍。只由 ESLint 执行的规则（perfectionist 排序等）在提交时就能自动修复，agent 不用等到 push 才发现
- **限制提交信息的啰嗦程度（2026-11-07 修订，`commit-body` 替代了 `commit-single-line`）**：原先要求只写一行标题，但有些提交需要列出改了哪几点。实际的问题是 AI 写得太多：改一点小东西，正文就是一大段。所以规则限制上限而不是要求下限：正文只能是「- 」列表、最多 5 条，有正文时标题下空一行。曾考虑过「改动超过 N 个文件必须逐条说明」，放弃了：文件数衡量不了改动需不需要解释（30 个文件的重命名一行就够），而且 agent 会照着文件清单凑条目，信息量为零
- **不注入提示词，靠报错引导 agent**：曾考虑提供 init 命令往使用方的 CLAUDE.md 注入说明（或写一行 `@node_modules/...` 导入）。放弃的原因：侵入使用方的文件；只对特定 agent 工具有效；同一份说明要和规则两处维护。改为把说明写进 `fail_text`，被拦一次就能看到；agent 也改为自动识别（Claude Code 会设置 `AI_AGENT`、`CLAUDECODE`），使用方不需要任何配置。代价见下文
- **关键路径用 lefthook 的 glob 配置（2026-11-07 修订，替代根目录的 `.risky-paths`）**：原先在脚本里用正则匹配，项目特有的路径写在单独的 `.risky-paths` 文件里。改为 lefthook 原生的 `glob`，所有配置都在 YAML 里，写法也更直观。代价：删除关键路径下的文件检查不出来（lefthook 的文件列表不含已删除的文件，用 `files` 自定义来源也一样）；使用方加路径要另写一个 job
- **测试到端到端这一层**：hooks 的问题大多出在拼接处而不是单个脚本，比如 extends 合并顺序、`stage_fixed` 是否把未暂存的改动带进提交、lefthook 的参数模板、不同终端下输出格式不同。这些只有真实执行 `git commit` 才能发现；升级 lefthook 时也靠它确认行为没变
- **lint / 格式化工具「装了哪个就跑哪个」**：共享给不同项目，有的只用 ESLint，有的不用 Prettier。没装的工具跳过，但根 `package.json` 声明了它或有它的配置文件时报错，避免依赖没装时检查静默失效
- **针对 AI 的常见失误**：忘记 `lint:sync`、改了依赖没更新 lockfile、调试留下的 `.only`、把 token 写进代码、提交信息加署名，这些 lint 查不到，hook 来兜底
- **`fail_text` 写修复方法而不是描述问题**：agent 读到"执行什么命令"比读一串报错更容易修对
- **密钥扫描用 secretlint 而不是 gitleaks**：secretlint 是 npm 包，随 `pnpm install` 安装；gitleaks 需要单独装系统二进制
- **共享包 + 使用方覆盖**：与 `@ruleo/eslint-config`、`@ruleo/tsconfig` 的做法一致，规则单一来源；只有依赖本仓库特有脚本（`lint:sync`）的检查放在使用方
- **不用 commitlint / commitizen**：评估过「commitlint 与内置规则二选一、commitizen 可选」的槽位方案。提交信息规则只有三条，用脚本实现零依赖、每次提交不多启动一个 Node 进程；同时保留两种实现等于同一套规范维护两份，已经出现过不一致（commitlint 预设自带标题长度、大小写等额外规则）。commitizen 只对人有用，而大部分提交来自 agent（总是用 `-m`）
- **逻辑放脚本而不是写在 `run` 里**：多行管道和转义写在 YAML 字符串里难读；脚本可以写注释、脱离 lefthook 单独运行测试，参数是普通的 `$1`，不会碰到 lefthook 模板的坑（git 没传某个参数时，`{2}` 这类模板原样保留而不是替换成空串）。抽出来时顺带修了内联版本的问题：`git commit -v` 附带的 diff 会被算进提交信息
- **脚本用 sh 而不是 Node**：git（Windows 上是 Git for Windows 自带的 sh）和 lefthook 2.x 本来就用 sh 执行，不额外引入兼容风险，也没有 Node 的启动开销
- **风险改动单独标记**：项目大部分代码由 agent 编写，agent 被检查拦住时常见的捷径是压掉检查本身，这类改动又最容易淹没在大 diff 里。人 review 的时间有限，先看这份清单收益最高。确认绑定暂存区内容的 hash，确认的就是用户看过的那份改动
- **输出为什么是 `output: [failure]`**：VS Code 的 Git 扩展提交失败时，弹窗只显示错误输出的第一个非空行。默认输出的第一行是带颜色码的标题框（弹窗里是乱码）；保留 summary 时，commit-msg 失败前已经通过的 pre-commit 会先打印一段 summary。只保留 failure 后第一行就是失败规则的说明，非终端环境下也没有颜色码，原先只为给 agent 去掉颜色和噪音而存在的 `agent.yml`、`lefthook-agent.yml`、`LEFTHOOK_CONFIG` 一并删掉
- **用环境变量区分 agent 的行为**：另给 agent 一份叠加 `exclude_tags` 的配置会覆盖使用方自己的 `exclude_tags`
- **一条规则一个文件**：每个文件开头说明做什么、依赖什么，读一个文件就能理解一条规则；新增、删除规则只动一个文件和入口的一行；tag 与文件同名，使用方可以按需关闭

## 代价与约束

- 使用方需要自己安装 `lefthook`、`secretlint`、`@secretlint/secretlint-rule-preset-recommend`，以及实际使用的 `oxlint` / `eslint` / `prettier`（都要装在根目录，脚本从根目录 `node_modules/.bin` 调用），并通过 `extends: [node_modules/@ruleo/lefthook-config/lefthook.yml]` 引用
- `piped: true`：前面的 job 失败后面就不再执行，一次只看到一类问题
- 输出只有失败的 job（`output: [failure]`），成功的 job 的输出看不到（如人提交时 `risky-changes` 的提示）；想看完整输出要设置 `LEFTHOOK_OUTPUT` 或个人的 `lefthook-local.yml`，使用方的 `lefthook.yml` 覆盖不了入口的 `output`
- `extends` 中的路径相对于仓库根目录而不是当前文件，写错时 lefthook 会静默忽略，所以入口里的路径写死为 `node_modules/@ruleo/lefthook-config/rules/...`
- 合并后使用方自己的 job 排在共享规则之前执行
- lefthook 的 `validate` 是对单个文件校验，使用方里只写部分字段的同名 job 会校验失败，所以覆盖时优先用 hook 级别的选项（如 `exclude`）
- `lefthook run` 默认会顺带安装 hooks，未决定启用前调试请加 `--no-auto-install`；`.git/info/lefthook.checksum` 存在时，lefthook 会认为已经安装过，配置一变就重新同步 hooks，撤销安装时要一并删除
- hook 能被 `git commit --no-verify` 或 `LEFTHOOK=0` 跳过，需要在 agent 一侧另行限制
- `risky-changes` 的人工确认靠约定 + `.claude/settings.json` 的 `permissions.deny` 防止 agent 自己运行 `approve`，挡不住刻意绕过（换一种写法调用脚本）；它防的是「顺手压掉检查」，不是对抗
- 依赖不写成 peerDependencies，只在 README 说明：pnpm 会把工作区包的 peer（包括 optional 的）装成它自己的依赖
- 测试约 25 秒（并发执行，一次端到端提交约 3 秒），Turborepo 缓存命中时不重跑
- `commit-body` 的上限（5 条）写死在脚本里，没有做成可配置：只有一个使用方，数值也还没验证过，需要时再用 lefthook 的 `templates`（使用方定义、共享包不给默认值）实现。`env` 不行：只能写在 job 上，使用方覆盖不了
- 需要判断的要求（简单改动只写标题、每条一句话、不列文件名）hook 查不了，只写在 `fail_text` 里，agent 第一次被拦下时才看到；每次被拦下都要重跑 pre-commit（约 3 秒）
- 自动识别 agent 依赖 agent 工具设置的环境变量，目前只验证了 Claude Code；在 Claude Code 里用 `!` 亲自提交也会被当成 agent，需要 `LEFTHOOK_AGENT=0`
- `lockfile`、`verify` 仍写死 `pnpm`，非 pnpm 项目需要用 `exclude_tags` 关闭
- 脚本只在 macOS 上测试过，Windows（Git for Windows 的 sh）未实测；以源码引用本包的仓库需要 `.gitattributes` 固定 `*.sh` 为 LF，否则 Windows 检出成 CRLF 后脚本无法执行
- 决定正式启用时，在根 `package.json` 加 `"prepare": "lefthook install"`，并把本文状态改为"已采纳"
