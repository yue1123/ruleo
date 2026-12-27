# Git hooks：lefthook，配置放在共享包

- 状态：试验中
- 日期：2026-11-05（最近修订：2026-12-23）

> 本文按时间记录选型和每次修订的原因。想先整体了解 hooks 做什么、为什么这样设计，读 [Git hooks 文档](/guide/git-hooks/)。

## 背景

`pnpm verify` 是完整检查，但需要每次手动运行。我们希望在提交时就拦下最常见的问题（格式、明显的 lint 错误、不规范的提交信息），同时：

1. 提交要快，不能每次都跑完整的 typecheck + test；
2. hooks 规则和 lint 规则一样只写一份，以后其他仓库也能复用；
3. 主要提交者是 AI agent：CLAUDE.md 里"改完必须跑 xxx"一类的约定只能靠它自觉，hook 把这些约定变成确定会执行的检查。

## 决策

- 用 [lefthook](https://lefthook.dev) 管理 Git hooks，只检查这次提交的增量：pre-commit 只处理暂存文件，类型检查只覆盖受影响的包；commit-msg 检查提交信息。完整的检查（全量 typecheck、lint、test）不在本地 hooks 里跑，交给远端的 CI
- **共享包** `configs/lefthook-config/`（`@ruleo/lefthook-config`）放通用规则，**每条规则一个文件**，按挂在哪个 hook 放在 `src/` 下的同名目录（`src/pre-commit/*.yml`、`src/commit-msg/*.yml`），由入口 `lefthook.yml` 按顺序 `extends` 组合；每个文件做什么见包内的 `README.md`：

  | hook       | 规则文件（= job 名 = tag）                                                                                                          |
  | ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
  | pre-commit | `conflict-markers`、`forbidden-files`、`secrets`、`risky-paths`、`lockfile`、`oxlint`、`eslint`、`stylelint`、`format`、`typecheck` |
  | commit-msg | `conventional-commits`、`commit-body`、`commit-no-co-author`                                                                        |
  | pre-push   | `linear-history`                                                                                                                    |

- **判定逻辑写成脚本**：有判定逻辑的规则（`risky-paths`、三条 commit-msg 规则，以及要先判断工具是否安装的 `secrets`、`oxlint`、`eslint`、`stylelint`、`format`，要找出受影响的包的 `typecheck`）调用 `src/scripts/<规则名>.sh`，yml 只描述何时、对哪些文件、失败了怎么办；只调用一个工具的规则（`lockfile`）保持内联；只按路径判断的规则（`forbidden-files`）完全用 glob 表达，不写脚本。脚本只用 POSIX sh，仓库根目录 `.gitattributes` 固定 `*.sh` 为 LF
- **改动关键配置需要人工确认**（`risky-paths` 用 glob 匹配关键配置：lint / tsconfig / hooks 等）：人提交只提示；agent 提交则阻断，直到用户运行 `risky-paths.sh approve` 确认当前暂存区 里

- **使用方**（根目录 `lefthook.yml`）只引用入口，再排除故意违规的 `configs/eslint-config/test/fixtures/**`。2026-11-11 修订：原先还有检查 `.oxlintrc.json` 是否同步的 `oxlintrc-in-sync` 和本仓库的关键路径 `risky-paths-local` 两个 job，已移除
- **拦下冲突标记（2026-12-27 修订）**：新增 `conflict-markers`。`ruleo upgrade-template` 留下的冲突被 `git commit -a` 提交进去过，git 只拦没有 `git add` 的。没有用 `git diff --check`：它把 `=======` 也当成冲突标记，Markdown 的标题会误报
- 不需要某条规则时，使用方在 hook 级别用 `exclude_tags` 按 tag 关闭
- **测试**（`configs/lefthook-config/test/`，随 `pnpm verify` 运行）：在临时 git 仓库里模拟使用方，分三层：配置结构（validate、job 顺序、命名约定）、脚本（直接运行，表格覆盖判定边界 + 静态检查）、端到端（真实的 `git commit`，经过 lefthook 和真实的 oxlint、ESLint、stylelint、Prettier、secretlint、turbo）
- **一份输出，适配终端、Git 客户端和 AI agent（2026-11-07 修订，删除了 `agent.yml` / `lefthook-agent.yml` / `LEFTHOOK_CONFIG`）**：入口设置 `output: [failure]`，全部通过时不输出，失败时先输出失败规则自己的说明。脚本保证失败时第一行是一句完整的话。行为上，规则自动识别 agent（看 agent 工具设的环境变量，可用 `LEFTHOOK_AGENT=1/0` 手动指定），`risky-paths` 对 agent 是阻断
- **不注入提示词**：不往使用方的 CLAUDE.md 等文件写任何内容，规则的 `fail_text` 就是给 agent 的说明
- 每个会失败的 job 都写了 `fail_text`，直接告诉 agent 下一步该执行什么
- **自动安装（2026-11-10 修订，原先不自动安装）**：根 `package.json` 加了 `"prepare": "lefthook install"`，`pnpm install` 后自动安装 hooks。不依赖 lefthook 自带的 postinstall：pnpm 10 默认不运行依赖包的安装脚本，而项目自己的 `prepare` 照常执行。没有 `.git` 的环境里 `lefthook install` 会失败，需要 `pnpm install --ignore-scripts`

## 原因

- **lefthook 而不是 husky + lint-staged**：一个工具就覆盖了 hooks 管理和"只处理暂存文件"，用 YAML 配置，支持 `extends` 合并，适合做成共享包；Go 写的二进制，启动快
- **去掉 pre-push 的 `verify`（2026-11-10 修订，原先 pre-push 跑完整的 `pnpm verify`）**：本地 hooks 只聚焦增量的内容（暂存的文件、受影响的包），完整的检查放到远端的 CI/CD 流水线里跑。共享配置不再挂 pre-push，使用方也不用再提供 `verify` 脚本。需要 push 前检查的项目可以在自己的 `lefthook.yml` 里加 pre-push job
- **重新挂上 pre-push，只查合并提交（2026-12-23 修订，新增 `linear-history`）**：希望主分支的提交是一条直线，看得清先后，也方便单独回滚。上一条去掉 pre-push 是因为完整检查太慢，这一条只看要推送的提交记录（约 0.03 秒），仍然是增量检查，两者不冲突
  - 真正的限制在代码平台（GitHub 的 Require linear history、GitLab 的 Fast-forward merge），本地 hook 能被 `--no-verify` 跳过，只负责早一点提醒。GitLab 的快进合并不看分支里面有没有合并提交，所以同一个脚本另有 `check` 模式给 CI 用
  - 不挂 `pre-merge-commit`：实测有冲突的合并、`git merge --no-verify` 不触发它；拦下后停在合并到一半的状态，再 `git commit` 就提交进去了
  - 不设 `merge.ff=only`：`--no-ff` 能绕过，分支分叉时的 `git merge --squash` 却会报错。只在 `prepare` 里设 `pull.rebase=true`，代价是有未提交的改动时 `git pull` 会拒绝执行
  - 功能分支也查，不只查主分支：考虑过只查推向主分支的提交，前提是合并时一律 squash。但一个分支里常有几个各自独立的提交，squash 会丢掉它们的提交信息，也没法单独回滚，所以默认 rebase 合并、squash 可选，功能分支里的合并提交就会原样进入主分支
  - 只报新增的合并提交：已有项目接入时不用改写历史
  - 模板不带 CI 检查：和 `pnpm verify` 一样，各团队用的平台不同，写法放在 [指南](/guide/git-hooks/linear-history#ci)
- **pre-commit 只对受影响的包跑 typecheck（2026-11-08 修订，原先 pre-commit 不跑 typecheck）**：原先认为 typecheck 需要整个项目，只放在 pre-push。改为只检查暂存文件所在的包，以及依赖这些包的包（改了类型可能破坏依赖方），类型错误在提交时就拦下：
  - 优先 `turbo run typecheck --filter=...{./包目录}`（命中 Turborepo 缓存时几乎不花时间）；没有 turbo 时用 `pnpm -r --if-present --filter ...{./包目录} run typecheck`；单包项目用 `npm run typecheck`。哪个包都没有 typecheck 脚本时跳过。应用放在仓库根目录时，根目录也按一个包检查（2026-12-27 修订：有 turbo 时看 `turbo.json` 有没有声明 `//#typecheck`，原先有 turbo 就一律跳过根目录，模板预设 turbo 之后应用里的类型错误能直接提交）
  - 共享 tsconfig 开启 `incremental`，`tsBuildInfoFile` 用 `${configDir}` 放到各包自己的 `node_modules/.cache/tsc/`（`base.json` 与 `node.json` 用不同文件名，同一个包的两个 tsconfig 不会互相覆盖）：Turborepo 缓存失效后，tsc 也只重新检查变化的部分
  - 排在 pre-commit 最后：最慢，前面的检查失败就不用等它；检查的是修复、格式化之后的内容
  - 全量 typecheck 当时仍由 pre-push 的 `pnpm verify` 负责；pre-push 移除后（见上一条）由 CI 负责
- **pre-commit 也跑 ESLint（2026-11-07 修订，原先只跑 oxlint）**：原先认为 ESLint 按包配置、较慢。实测从仓库根目录对跨 3 个包的 6 个文件运行约 1 秒（oxlint 约 0.14 秒），ESLint 10 会为每个文件找最近的 `eslint.config.*`，按包配置也不是障碍。只由 ESLint 执行的规则（perfectionist 排序等）在提交时就能自动修复，agent 不用等到 push 才发现
- **限制提交信息的啰嗦程度（2026-11-07 修订，`commit-body` 替代了 `commit-single-line`）**：原先要求只写一行标题，但有些提交需要列出改了哪几点。实际的问题是 AI 写得太多：改一点小东西，正文就是一大段。所以规则限制上限而不是要求下限：正文只能是「- 」列表、最多 5 条，有正文时标题下空一行。曾考虑过「改动超过 N 个文件必须逐条说明」，放弃了：文件数衡量不了改动需不需要解释（30 个文件的重命名一行就够），而且 agent 会照着文件清单凑条目，信息量为零
- **不注入提示词，靠报错引导 agent**：曾考虑提供 init 命令往使用方的 CLAUDE.md 注入说明（或写一行 `@node_modules/...` 导入）。放弃的原因：侵入使用方的文件；只对特定 agent 工具有效；同一份说明要和规则两处维护。改为把说明写进 `fail_text`，被拦一次就能看到；agent 也改为自动识别（Claude Code 会设置 `AI_AGENT`、`CLAUDECODE`），使用方不需要任何配置。代价见下文
- **关键路径用 lefthook 的 glob 配置（2026-11-07 修订，替代根目录的 `.risky-paths`）**：原先在脚本里用正则匹配，项目特有的路径写在单独的 `.risky-paths` 文件里。改为 lefthook 原生的 `glob`，所有配置都在 YAML 里，写法也更直观。代价：删除关键路径下的文件检查不出来（lefthook 的文件列表不含已删除的文件，用 `files` 自定义来源也一样）；使用方加路径要另写一个 job。2026-11-09 补充：glob 覆盖本包会执行的每个工具（ESLint、oxlint、stylelint、Prettier、secretlint）的配置和 ignore 文件，原先漏了 stylelint、Prettier 和 ignore 文件
- **新增的快照和新包里的配置不需要确认（2026-11-18 修订，原先按路径一律确认）**：新建子包时，脚手架里的 `tsconfig.json` 等文件每次都要人 approve，确认的却不是对已有检查的放宽。现在由 `risky-paths.sh` 放行两类新增文件：新的测试快照；离它最近的 `package.json` 也是新增的（即整个包是新的）的工具配置。没有改成「新增文件一律放行」：新建 ignore 文件、`lefthook-local.yml`、`.claude/settings.local.json`，或在已有包的子目录放一份就近生效的 lint 配置，都是放宽检查最省事的办法。已知的口子：agent 可以新建一个包、在里面写宽松的配置，好在新包本身是一大块新代码，人 review 时看得到。2026-11-20 补充：仓库的第一次提交整体放行。`create-ruleo` 生成的项目 `git init` 后第一次提交，`.prettierignore`、`lefthook.yml` 等每次都要人确认，同样是脚手架而不是放宽已有的检查；与新包的理由相同，整个仓库都是新的。判断条件是「仓库里没有任何提交」（`git rev-list --all` 为空）而不是「没有 HEAD」：orphan 分支也没有 HEAD，暂存区却带着原来的文件。同时修了 orphan 分支上的一个漏洞：没有 HEAD 时 diff 以空树为基准，所有文件都算新增，已有包会被当成新包放行；现在没有 HEAD 时不认任何文件是新增的
- **测试到端到端这一层**：hooks 的问题大多出在拼接处而不是单个脚本，比如 extends 合并顺序、`stage_fixed` 是否把未暂存的改动带进提交、lefthook 的参数模板、不同终端下输出格式不同。这些只有真实执行 `git commit` 才能发现；升级 lefthook 时也靠它确认行为没变
- **样式文件用 stylelint（2026-11-08 新增）**：与 oxlint、ESLint 同样的做法：`--fix` 后重新暂存、开缓存（`node_modules/.cache/stylelint-lefthook/`）、没装就跳过。glob 包含 `.vue`，`<style>` 也会检查，需要使用方的配置给 `.vue` 指定 `customSyntax`。2026-11-09 修订：配置没指定 `customSyntax`（只用 stylelint 查 CSS 的项目）时跳过 `.vue`，不再每次提交 `.vue` 都报语法错误；用 `stylelint --print-config` 判断
- **压缩产物不做 lint 和格式化（2026-11-08 新增）**：仓库里会有直接提交的第三方压缩文件（`jquery.min.js`、`vue.runtime.prod.js` 等），后缀也是 `.js` / `.css`。`oxlint`、`eslint`、`stylelint`、`format` 跳过它们，`secrets` 仍然扫描。2026-11-09 修订：原先在四个 yml 里各写一份 `exclude`，只看文件名（带 `.min.` / `.prod.` 一段），会误伤 `webpack.prod.js`、`vite.config.prod.js` 这类手写的配置文件，四份的扩展名也已经不一致。改为 `tool.sh` 的 `is_minified` 一处判断：文件名带 `.min.` / `.prod.` 一段，**且**有超过 500 个字符的行
- **lint / 格式化工具「装了哪个就跑哪个」**：共享给不同项目，有的只用 ESLint，有的不用 Prettier。没装的工具跳过，但根 `package.json` 声明了它或有它的配置文件时报错，避免依赖没装时检查静默失效
- **针对 AI 的常见失误**：改了依赖没更新 lockfile、把 token 写进代码、提交信息加署名，这些 lint 查不到，hook 来兜底
- **`fail_text` 写修复方法而不是描述问题**：agent 读到"执行什么命令"比读一串报错更容易修对
- **密钥扫描用 secretlint 而不是 gitleaks**：secretlint 是 npm 包，随 `pnpm install` 安装；gitleaks 需要单独装系统二进制。2026-11-29 修订：secretlint 升到 14，官方规则集内置进 secretlint，peer 里删掉已废弃的 `@secretlint/secretlint-rule-preset-recommend`；规则 id 不变，`src/config/secretlint.json` 不用改。仍然用 `--secretlintrc` 指定本包的配置（v14 没有配置文件时也会跑推荐规则，但会先读项目自己的 `.secretlintrc`）
- **工具声明为 peerDependencies（2026-11-10 修订，原先不声明，只在 README 说明）**：让使用方从 `package.json` 就能看出要装哪些工具、支持什么版本。`lefthook` 是必需的 peer；lint、格式化工具、`secretlint` 和规则集、`turbo` 标为可选（`peerDependenciesMeta`）。同日修订：`secretlint` 和规则集原先是必需的 peer，会被自动安装；改为可选后与其他工具一致，「装了才扫描」，不需要密钥扫描的项目不用装。代价：项目没装时 `secrets` 静默跳过，密钥扫描不再是默认就有的。实测 npm 和 pnpm 10 都会自动安装缺少的必需 peer，并链接到根目录的 `node_modules/.bin`，规则照常能找到；可选的 peer 不会被自动安装，「装了哪个就跑哪个」不受影响。原先担心的「pnpm 会把工作区包的 peer 装成它自己的依赖」，在本仓库只影响 `configs/lefthook-config` 自己（它的 `devDependencies` 本来就装了这些工具），根目录没有多出可选的工具。曾考虑过让 secretlint 作为本包的 `dependencies`、脚本从本包位置解析它：每次提交多启动一次 Node（约 20ms），也打破了「工具由使用方安装」的统一做法，最后没有采用
- **共享包 + 使用方覆盖**：与 `@ruleo/eslint-config`、`@ruleo/ts-config` 的做法一致，规则单一来源；只有依赖本仓库特有脚本的检查放在使用方
- **不用 commitlint / commitizen**：评估过「commitlint 与内置规则二选一、commitizen 可选」的槽位方案。提交信息规则只有三条，用脚本实现零依赖、每次提交不多启动一个 Node 进程；同时保留两种实现等于同一套规范维护两份，已经出现过不一致（commitlint 预设自带标题长度、大小写等额外规则）。commitizen 只对人有用，而大部分提交来自 agent（总是用 `-m`）
- **逻辑放脚本而不是写在 `run` 里**：多行管道和转义写在 YAML 字符串里难读；脚本可以写注释、脱离 lefthook 单独运行测试，参数是普通的 `$1`，不会碰到 lefthook 模板的坑（git 没传某个参数时，`{2}` 这类模板原样保留而不是替换成空串）。抽出来时顺带修了内联版本的问题：`git commit -v` 附带的 diff 会被算进提交信息
- **脚本用 sh 而不是 Node**：git（Windows 上是 Git for Windows 自带的 sh）和 lefthook 2.x 本来就用 sh 执行，不额外引入兼容风险，也没有 Node 的启动开销
- **关键配置的改动单独标记**：项目大部分代码由 agent 编写，agent 被检查拦住时常见的捷径是放宽检查本身，这类改动又最容易淹没在大 diff 里。人 review 的时间有限，先看这份清单收益最高。确认绑定暂存区内容的 hash，确认的就是用户看过的那份改动
- **代码里压掉检查的写法交给 ESLint（2026-11-07 修订，移除 `risky-changes`）**：原先的 `risky-changes` 在 hook 里用正则扫描暂存区新增的行，发现 `eslint-disable` / `oxlint-disable`、`@ts-ignore` / `@ts-expect-error` / `@ts-nocheck`、覆盖率 ignore、测试 `.skip` / `.todo` / `xit` 时对 agent 阻断，删除测试文件也会标记。这些都是代码内容层面的约束，后续不在 hook 里实现，改由 ESLint 规则实现（如 `@typescript-eslint/ban-ts-comment`、`@eslint-community/eslint-comments` 的 `no-unlimited-disable` / `require-description`、测试框架插件的 `no-disabled-tests`）：编辑器里就能看到、`pnpm verify` 和 pre-commit 的 `eslint` 都会执行，也不用再维护一套正则。实现之前这几类改动暂时没有专门的检查；「删除测试文件」ESLint 查不出来，暂不处理。2026-11-09 已实现：`eslint-disable` 必须点名规则（`unicorn/no-abusive-eslint-disable`）并写原因（`@eslint-community/eslint-comments/require-description`）；禁止 `oxlint-disable` 和覆盖率 ignore 注释（`no-warning-comments`，oxlint 也认 `eslint-disable`，统一写法才查得到原因）；`vitest/no-disabled-tests`。`@ts-ignore` 仍允许，但要写原因（`ban-ts-comment`），与「每处压掉检查都要写原因」一致
- **路径判断用 glob，内容判断交给 lint（2026-11-08 修订）**：原先 `forbidden-files` 在脚本里用正则匹配路径，`no-only-tests` 在脚本里用正则扫描测试文件内容。改为：
  - 入口设置 `glob_matcher: doublestar`。lefthook 默认的匹配器里 `**/x` 匹配不到根目录的 `x`、`*` 会跨目录，各规则只能写成 `{x,**/x}`；doublestar 与 `.gitignore` 语义一致，每个模式只写一次。代价：这是全局设置，使用方自己的 glob 也按这个语义；同一文件匹配多条 glob 时会在 `{staged_files}` 里重复，所以不同时写 `x` 和 `**/x`
  - `forbidden-files` 改为 `glob` + `exclude`，进入 `run` 的文件都是违规的，删除了脚本。glob 写 `**/.env` 和 `**/.env.*`，不写 `**/.env*`：后者会误伤 `.envrc`（direnv）、`.env-cmdrc`（2026-11-09 修订）。job 自己的 `exclude` 和使用方 hook 级别的 `exclude` 会叠加生效
  - `no-only-tests` 移除，改由 `@ruleo/eslint-config` 的 `vitest/no-focused-tests` 检查（实际由 oxlint 执行，编辑器里就能看到，pre-commit 的 `oxlint` 和 `pnpm verify` 都会跑）。原脚本还能识别 Playwright 的 `test.describe.only`，现在不再覆盖
  - 为什么提交时就要拦下 `.only`：它会让同一文件里的其他用例被跳过。调试时加上、忘了删是常见失误；之后 CI 显示「通过」，其实只跑了一部分，被跳过的用例可能正好覆盖重要逻辑
- **放行 `.env`，只拦 `.local`（2026-11-29 修订）**：`forbidden-files` 原先拦下 `.env`、`.env.*`（`.env.example` 除外），和 Vite「`.env`、`.env.<环境>` 提交，`.local` 不提交」的约定冲突：`@ruleo/vite-config` 按提交的 `.env` 文件生成环境变量的类型，模板的 `msw` 层放 mock 开关的 `.env`、`.env.development` 也提交不了。现在只拦 `.env.local`、`.env.*.local` 和 `dist/`。代价是写进 `.env` 的密钥只能靠 `secrets` 按内容扫描，所以模板的 base 层改为默认安装 secretlint；它只认得出 AWS、GitHub、私钥这类有固定格式的密钥，`DB_PASSWORD=…` 这种普通键值拦不住，文档里写明密钥放 `.env.local`
- **输出为什么是 `output: [failure]`**：VS Code 的 Git 扩展提交失败时，弹窗只显示错误输出的第一个非空行。默认输出的第一行是带颜色码的标题框（弹窗里是乱码）；保留 summary 时，commit-msg 失败前已经通过的 pre-commit 会先打印一段 summary。只保留 failure 后第一行就是失败规则的说明，非终端环境下也没有颜色码，原先只为给 agent 去掉颜色和噪音而存在的 `agent.yml`、`lefthook-agent.yml`、`LEFTHOOK_CONFIG` 一并删掉
- **lefthook 固定在 2.2.x（2026-12-23 修订）**：实测新项目按 `^2.2.2` 装到 2.3.3，失败时第一行变成 `│ conventional-commits › exit status 1`，说明落到第二行。这一行是 2.3.2 加的，在代码里写死，`output` 的各个选项都去不掉；`follow: true` 能避开，但要打开所有 job 的输出，通过的规则也会打印。所以 peer、本仓库和模板都写 `~2.2.2`。上游提供选项后再升
- **merge、rebase 由脚本判断，不用 lefthook 的 `skip`（2026-12-23 修订）**：写了 `skip: merge` 时 lefthook 每次都运行 `git show` 看 HEAD，新仓库第一次提交还没有 HEAD，提交成功却打印一段 git 的「致命错误」。改为脚本看 git 目录里的 `MERGE_HEAD`、`rebase-merge`、`rebase-apply`
- **用环境变量区分 agent 的行为**：另给 agent 一份叠加 `exclude_tags` 的配置会覆盖使用方自己的 `exclude_tags`
- **一条规则一个文件**：每个文件开头说明做什么、依赖什么，读一个文件就能理解一条规则；新增、删除规则只动一个文件和入口的一行；tag 与文件同名，使用方可以按需关闭

## 代价与约束

- 使用方需要自己安装 `lefthook`（必需的 peer，npm / pnpm 默认会自动安装），以及实际使用的 `oxlint` / `eslint` / `stylelint` / `prettier` / `secretlint` / `turbo`（都要装在根目录，脚本从根目录 `node_modules/.bin` 调用），并通过 `extends: [node_modules/@ruleo/lefthook-config/lefthook.yml]` 引用
- `piped: true`：前面的 job 失败后面就不再执行，一次只看到一类问题
- 输出只有失败的 job（`output: [failure]`），成功的 job 的输出看不到（如人提交时 `risky-paths` 的提示）；想看完整输出要设置 `LEFTHOOK_OUTPUT` 或个人的 `lefthook-local.yml`，使用方的 `lefthook.yml` 覆盖不了入口的 `output`
- `extends` 中的路径相对于仓库根目录而不是当前文件，写错时 lefthook 会静默忽略，所以入口里的路径写死为 `node_modules/@ruleo/lefthook-config/src/<hook>/...`
- 合并后使用方自己的 job 排在共享规则之前执行
- lefthook 的 `validate` 是对单个文件校验，使用方里只写部分字段的同名 job 会校验失败，所以覆盖时优先用 hook 级别的选项（如 `exclude`）
- `lefthook run` 默认会顺带安装 hooks，未决定启用前调试请加 `--no-auto-install`；`.git/info/lefthook.checksum` 存在时，lefthook 会认为已经安装过，配置一变就重新同步 hooks，撤销安装时要一并删除
- hook 能被 `git commit --no-verify` 或 `LEFTHOOK=0` 跳过，需要在 agent 一侧另行限制
- `risky-paths` 的人工确认靠约定 + `.claude/settings.json` 的 `permissions.deny` 防止 agent 自己运行 `approve`，挡不住刻意绕过（换一种写法调用脚本）；它防的是「顺手放宽检查」，不是对抗
- 测试约 25 秒（并发执行，一次端到端提交约 3 秒），Turborepo 缓存命中时不重跑
- `commit-body` 的上限（5 条）写死在脚本里，没有做成可配置：只有一个使用方，数值也还没验证过，需要时再用 lefthook 的 `templates`（使用方定义、共享包不给默认值）实现。`env` 不行：只能写在 job 上，使用方覆盖不了
- 需要判断的要求（简单改动只写标题、每条一句话、不列文件名）hook 查不了，只写在 `fail_text` 里，agent 第一次被拦下时才看到；每次被拦下都要重跑 pre-commit（约 3 秒）
- 自动识别 agent 依赖 agent 工具设置的环境变量（2026-12-16 修订，原先只认 `AI_AGENT`、`CLAUDECODE`，不设这两个的 agent 能自己运行 `approve`；现在加上了 Cursor、Codex、Copilot、Antigravity 的，[清单和来源](/guide/git-hooks/ai-agents#detect)）。只收有文档或源码依据、人在同一个编辑器里自己敲命令时没有的：认错人会让使用者提交不了，比漏认更烦人。`@ruleo/cli` 用同一份清单，一边是 sh、一边是 TS，没法共用代码，由测试对照。只在 Claude Code 上实测过；在 Claude Code 里用 `!` 亲自提交也会被当成 agent，需要 `LEFTHOOK_AGENT=0`
- `typecheck` 检查的是磁盘上的文件：要检查的包里有未暂存的改动或未跟踪的文件时直接报错（2026-11-09 修订，原先照常检查，结果可能不代表这次提交），需要先 `git add` 或 stash；job 不写 glob、由脚本从 git 取暂存的改动（含删除的文件、`json`），使用方 hook 级别的 `exclude` 对它不生效；monorepo 根目录（不属于任何子包）的文件不检查；npm / yarn workspaces 没装 turbo 时选不出部分包，退回根目录的 `typecheck` 脚本（检查全部）
- `typecheck` 让每次改动 TS 文件的提交多花几秒（没命中缓存时取决于受影响的包有多大），太慢时可以用 `exclude_tags: [typecheck]` 关闭，交给 CI
- 测试、depcheck、没被改动波及的包在本地没有自动检查，使用方需要在 CI 里跑完整检查；没有 CI 的项目要自己记得跑
- `lockfile` 仍写死 `pnpm`，非 pnpm 项目需要用 `exclude_tags` 关闭
- 脚本只在 macOS 上测试过，Windows（Git for Windows 的 sh）未实测；以源码引用本包的仓库需要 `.gitattributes` 固定 `*.sh` 为 LF，否则 Windows 检出成 CRLF 后脚本无法执行
