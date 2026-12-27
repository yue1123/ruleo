# Git hooks 规则

每条规则是 `configs/lefthook-config/src/<hook>/` 下的一个文件，文件名同时是 job 名和 tag。关闭某条规则见 [配置与定制](/guide/git-hooks/configuration#disable)。

## 总览

按执行顺序排列：

| 规则                                          | hook       | 做什么                                     | 会改文件 |
| --------------------------------------------- | ---------- | ------------------------------------------ | -------- |
| [conflict-markers](#conflict-markers)         | pre-commit | 不能带着冲突标记提交                       | 否       |
| [forbidden-files](#forbidden-files)           | pre-commit | 禁止提交 `.env.local` 和 `dist/`           | 否       |
| [secrets](#secrets)                           | pre-commit | 扫描密钥、令牌                             | 否       |
| [risky-paths](#risky-paths)                   | pre-commit | 关键配置有改动时，agent 提交需人工确认     | 否       |
| [lockfile](#lockfile)                         | pre-commit | 改了 `package.json` 时确认 lockfile 已更新 | 否       |
| [oxlint](#oxlint-eslint)                      | pre-commit | 检查并修复脚本文件                         | 是       |
| [eslint](#oxlint-eslint)                      | pre-commit | 检查并修复脚本文件                         | 是       |
| [stylelint](#stylelint)                       | pre-commit | 检查并修复样式文件                         | 是       |
| [format](#format)                             | pre-commit | Prettier 格式化                            | 是       |
| [typecheck](#typecheck)                       | pre-commit | 对受影响的包做类型检查                     | 否       |
| [conventional-commits](#conventional-commits) | commit-msg | 标题符合 Conventional Commits              | 否       |
| [commit-body](#commit-body)                   | commit-msg | 正文只能是短列表                           | 否       |
| [commit-no-co-author](#commit-no-co-author)   | commit-msg | 不加署名行                                 | 否       |
| [linear-history](#linear-history)             | pre-push   | 要推送的提交里不能有合并提交               | 否       |

## pre-commit

### conflict-markers

拦下带着冲突标记（行首的 `<<<<<<<`、`>>>>>>>`）的文件。`git merge`、`git rebase` 和 [`ruleo upgrade-template`](/reference/create#conflicts) 的冲突都管。

- 为什么：git 自己只拦还没 `git add` 的冲突文件。用 `git commit -a` 或先 `git add -A`，git 就当成已经处理好了，标记会跟着提交进去
- 被拦下时：合并两边的内容，删掉三种标记，重新 `git add`
- 只看这次新增的行：仓库里原来就有标记的文件（讲冲突的文档、测试样例），改别处时不会报。单独一行 `=======` 不算，Markdown 用它写标题
- 它排在最前面：Prettier 会改写 Markdown 里的标记，放在 [format](#format) 后面就认不出来了

### forbidden-files

禁止提交本地环境变量文件和构建产物：`.env.local`、`.env.*.local`（如 `.env.development.local`）、`dist/`。

- 为什么：`.local` 结尾的是个人的本地配置，按 Vite 的约定放密钥和只在自己机器上用的值，不进版本库；构建产物会让 diff 膨胀、制造冲突。两者都应该在 `.gitignore` 里，但 `.gitignore` 漏写、或用 `git add -f` 时就会混进来
- `.env`、`.env.development`、`.env.production` 这类可以提交：它们放团队共用、可以公开的值，[环境变量的类型](/reference/vite/conventions#env) 也按它们生成。误写进去的密钥由下面的 [secrets](#secrets) 按内容扫描
- 被拦下时：`git restore --staged <文件>` 移出暂存区，必要时补充 `.gitignore`

::: details 判定方式与取舍
怎么判定：完全由 `glob` 决定，能进入这条规则的文件都是违规的。

为什么不再拦 `.env`：原先 `.env`、`.env.*` 都不让提交，和 Vite「`.env` 提交、`.local` 不提交」的约定冲突，模板里放 mock 开关的 `.env` 也提交不了。现在只拦 `.local`，密钥靠 secrets 扫描，见 [架构决策](/design/decisions/git-hooks)。
:::

### secrets

用 [secretlint](https://github.com/secretlint/secretlint) 扫描暂存文件里的密钥、令牌（AWS、GitHub、私钥等，规则集是 secretlint 自带的 `@secretlint/secretlint-rule-preset-recommend`）。

- 被拦下时：从代码中移除，改为读环境变量。如果密钥已经提交过，就要视为已泄露并更换，从历史里删掉不够
- 可选，装了才扫描：`secretlint`（14 及以上）是本包的可选 peer，不会自动安装。`create-ruleo` 生成的项目已经装好；手动接入的项目需要密钥扫描时在项目根目录安装：`pnpm add -D secretlint`。规则集从 v14 起内置在 secretlint 里，不用另装 `@secretlint/secretlint-rule-preset-recommend`（这个包已废弃，v14 也不会加载它）。没装、项目里也没有它的痕迹时，这条规则会跳过；`package.json` 里声明了却没装时报错
- 只认有固定格式的密钥（AWS、GitHub、私钥等）：`DB_PASSWORD=hunter2` 这种普通的键值认不出来，这类值放 `.env.local`
- 配置：规则集固定是本包的 `src/config/secretlint.json`，不读项目自己的 `.secretlintrc`；项目根目录的 `.secretlintignore` 仍然生效

::: details 为什么用 secretlint 而不是 gitleaks
secretlint 是 npm 包，随 `pnpm install` 安装；gitleaks 要单独装系统二进制，agent 的环境里多半没有。
:::

### risky-paths

改动了关键配置的提交单独标出来：人提交照常通过，只打印一行提示（默认的输出设置下看不到，[查看完整输出](/guide/git-hooks/configuration#output) 时才有）；agent 提交则阻断，直到人确认。

- 被拦下时：agent 先尝试去掉这些改动；确实需要的，由用户查看后运行 `approve`。完整流程见 [与 AI agent 协作](/guide/git-hooks/ai-agents#risky-paths)

关键配置包括：

- hooks 会执行的每个工具的配置和 ignore 文件：ESLint、oxlint、stylelint、Prettier、secretlint
- `tsconfig*.json`、`.dependency-cruiser.*`、Knip 的配置（`knip.config.*`、`knip.json`、`.knip.json` 等）
- [ruleo CLI](/design/decisions/ruleo-cli)（`@ruleo/cli`）的配置 `ruleo.config.*`：它决定项目跑哪些团队的检查，删掉里面的一个插件就少了一批检查
- lefthook 的配置文件（`lefthook.yml`、与它合并的 `lefthook-local.yml`，以及 lefthook 认的其他写法：`.yaml` / `.json` / `.jsonc` / `.toml`、点开头、放在 `.config/` 下）、`.claude/settings*.json`
- pnpm 的设置 `pnpm-workspace.yaml`、`.npmrc`：依赖的 [供应链防护](/design/decisions/supply-chain) 写在这里
- 测试快照 `__snapshots__/`

往 `.prettierignore` 里加一行和关掉一条规则效果一样，所以 ignore 文件也算。完整列表见 `src/pre-commit/risky-paths.yml`。

只能拦下提交进仓库的改动：没有提交的个人配置（如加进 `.gitignore` 的 `lefthook-local.yml`）、环境变量 `LEFTHOOK_CONFIG` 指定的配置，放在磁盘上就能改写或关掉 hooks，pre-commit 管不到。

加项目自己的关键路径见 [配置与定制](/guide/git-hooks/configuration#risky-paths-local)。

仓库的第一次提交（`git init` 之后还没有任何提交，如 `create-ruleo` 生成的项目）整体放行，人提交时也不提示：整个仓库都是新的，没有已有的检查可以放宽。只看有没有提交，不看有没有 HEAD：`git checkout --orphan` 出来的分支也没有 HEAD，暂存区却带着原来的全部文件，照旧要确认，而且这时不认任何文件是「新增」的。

之后新增的文件有两类不算关键改动：

- 新的测试快照：新增快照就是新增断言，想让测试放过错误行为，得改已有的快照
- 新包里的工具配置：`tsconfig*.json`、ESLint、oxlint、stylelint、Prettier 的配置和 `.dependency-cruiser.*`，并且离它最近的 `package.json` 也是这次新增的。新建子包时不用再确认一遍脚手架

其余照旧要确认，新增的也一样：

- ignore 文件、lefthook 的配置文件、`.claude/settings*.json`：新建一个就能跳过检查或改写 hooks
- 已有的包里新增配置：ESLint、oxlint 都会就近找配置，在子目录放一份就能关掉那块目录的检查
- 改名、移动已有的配置文件：git 认得出改名，不算新增

### lockfile

改了任何 `package.json` 时，确认 `pnpm-lock.yaml` 已经同步更新、并且更新已经暂存。不修改任何文件。

1. `pnpm-lock.yaml` 有未暂存的改动（或还没 `git add` 过）时拦下：下一步读的是磁盘上的 lockfile，不先查这一步，运行了 `pnpm install` 却忘了 `git add` 的提交会通过，提交进去的还是旧的 lockfile
2. 运行 `pnpm install --frozen-lockfile --ignore-scripts`，lockfile 与 `package.json` 不一致时拦下

- 为什么：手改 `package.json` 加依赖、忘了重新 install，是 agent 常见的失误。lockfile 不同步时，别人 install 的结果就和你的不一样
- 被拦下时：运行 `pnpm install`，然后 `git add pnpm-lock.yaml`

### oxlint / eslint {#oxlint-eslint}

对暂存的 `js` / `jsx` / `mjs` / `cjs` / `ts` / `tsx` / `mts` / `cts` / `vue` 文件运行 `--fix`，修复的结果重新暂存，剩下的问题报错。

- 被拦下时：按报错修改代码，`git add` 后重新提交
- 两个都装了时都跑，oxlint 在前：oxlint 快，能自动修的先修掉；ESLint 补上 oxlint 不支持的规则（perfectionist 排序、部分 React 规则、`no-restricted-syntax` 等）
- 太慢时（比如 ESLint 有大量类型感知规则）：用 `exclude_tags: [eslint]` 关掉，交给 CI。`exclude_tags: [lint]` 同时关掉 oxlint、ESLint、stylelint

代码里「压掉检查」的写法（`eslint-disable`、`@ts-ignore`、测试里的 `.only` / `.skip`）也由这两条规则通过 lint 规则检查，hook 里没有单独的规则，原因见 [设计理念](/design/git-hooks/principles#glob-vs-lint)。

::: details ESLint 的运行细节
避免重复报错：ESLint 应关闭 oxlint 已执行的规则（用 `eslint-plugin-oxlint`；`@ruleo/eslint-config` 已经处理好），否则同一个问题报两次。

配置查找：ESLint 从仓库根目录运行，每个文件使用离它最近的 `eslint.config.*`。需要 ESLint 9+；ESLint 9 在 monorepo 里每个包各有配置时，需要 `--flag v10_config_lookup_from_file`（ESLint 10 默认如此）。不在任何配置范围内的文件会先被过滤掉。

缓存：ESLint 开了缓存（`node_modules/.cache/eslint-lefthook/`）。
:::

::: details 为什么提交时也跑 ESLint
实测从仓库根目录对跨 3 个包的 6 个文件运行约 1 秒（oxlint 约 0.14 秒），可以接受。只由 ESLint 执行的规则（如 perfectionist 排序）在提交时就能自动修复，不用等到 CI 才发现。
:::

### stylelint

对暂存的 `css` / `scss` / `less` / `vue` 文件运行 `stylelint --fix`，修复的结果重新暂存。开了缓存（`node_modules/.cache/stylelint-lefthook/`）。

- 被拦下时：按报错修改样式，`git add` 后重新提交
- `.vue` 文件需要使用方的 stylelint 配置为它指定 `customSyntax`（如 `postcss-html`；`stylelint-config-recommended-vue` 已包含）。没指定时，规则自动跳过 `.vue`，只检查样式文件：否则 stylelint 会把整个 `.vue` 当 CSS 解析而报一堆语法错误。判断方式是用 `stylelint --print-config` 看第一个 `.vue` 文件解析出的配置；解析配置出错（如 `customSyntax` 指定的模块没装）时照常运行，由 stylelint 报出来
- 暂存的文件都被 `.stylelintignore` 忽略时不报错

### format

对所有暂存文件运行 `prettier --write`，结果重新暂存。Prettier 不认识的文件类型会跳过。

- 被拦下时：通常是文件有语法错误，Prettier 解析不了

### typecheck

只对暂存改动所在的包、以及依赖这些包的包运行它们的 `typecheck` 脚本。为什么这样设计，见 [工作原理：类型检查只查受影响的包](/design/git-hooks/how-it-works#typecheck)。

- 被拦下时：修类型错误，不要用 `any`、`@ts-ignore` 绕过。报的是「有未暂存的改动」时，按提示 `git add` 或 stash（见 [日常使用](/guide/git-hooks/daily-use#partial)）
- 太慢时：用 `exclude_tags: [typecheck]` 关掉，交给 CI

按顺序选第一个适用的执行方式：

| 情况                             | 执行                                                        |
| -------------------------------- | ----------------------------------------------------------- |
| monorepo，且有 `turbo.json`      | `turbo run typecheck --filter=...{./包目录}`                |
| pnpm monorepo，没有 `turbo.json` | `pnpm -r --if-present --filter ...{./包目录} run typecheck` |
| 单包项目（见下面的细节）         | `npm run typecheck`                                         |
| 没有任何包提供 `typecheck` 脚本  | 跳过                                                        |

细节：

- 有 `turbo.json` 却没装 turbo 时报错（多半是忘了 install）
- 没有 `typecheck` 脚本的包由 turbo / pnpm 自己跳过
- 建议在 tsconfig 里开启 `incremental`：Turborepo 缓存失效后，tsc 也只重新检查变化的部分。`@ruleo/ts-config` 已经开启
- 这条规则自己从 git 取暂存的改动（为了包含删除的文件），所以使用方 hook 级别的 `exclude` 对它不生效：只要还暂存了没被排除的文件，被排除的文件照样参与类型检查。暂存的文件全部被排除时，这条规则不运行
- monorepo 根目录（不属于任何子包）的文件不检查，根目录的 `typecheck` 一般会检查全部包。例外：根目录本身就是一个包（应用放在根目录、`packages/` 下是它用的本地包，`create-ruleo` 生成的项目就是这样）。怎么认出来：有 `turbo.json` 时，看它有没有声明 `//#typecheck`（turbo 只运行声明过的根目录任务）；没有 turbo 的 pnpm monorepo，看根目录 `package.json` 的 `dependencies` 有没有用 `workspace:` 依赖子包。这时根目录的文件按根目录这个包检查；子包改动时，依赖它的根目录也一起检查。没有 turbo 时，只在 `devDependencies` 里用 `workspace:`（比如根目录依赖本地的 ESLint 配置包）不算，根目录仍然不检查。检查根目录时，仓库里任何未暂存的改动、未跟踪的文件都会拦下（根目录的 `typecheck` 读哪些文件看不出来）
- 「单包项目」指 `pnpm-workspace.yaml` 没有声明子包、`package.json` 里也没有 `workspaces`。pnpm 10 的设置也写在 `pnpm-workspace.yaml` 里（比如 `pnpm approve-builds` 生成的）：没有这个文件、文件里没有顶层的 `packages` 字段、或 `packages` 是空数组，都按单包项目运行根目录的 `typecheck`

## commit-msg {#commit-msg}

### conventional-commits

提交信息的第一行要符合 [Conventional Commits](https://www.conventionalcommits.org/)：`type(scope)!: 描述`。

可用的 type：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`。merge、rebase 时不检查。

`git commit --fixup` / `--squash` 生成的提交（标题以 `fixup! `、`squash! `、`amend! ` 开头，`git rebase --autosquash` 时合进目标提交）：标题是 git 照抄的目标提交标题，不检查；`amend! ` 提交的正文是替换目标提交的新信息，检查它的第一行。

`git revert` 生成的提交（标题是 git 写的 `Revert "<目标提交的标题>"`，正文有 `This reverts commit <哈希>.`）：标题不检查。没有冲突的 `git revert` 不触发 commit-msg，有冲突、解决后运行 `git revert --continue` 时才会检查到它；自己把标题写成 `Revert` 开头、正文里没有 git 写的那一行的，照常检查。

```
feat(web): 新增用户列表页        ✓
fix: 修复分页越界                ✓
feature: 新增登录页              ✗ type 不在列表里
新增登录页                       ✗ 没有 type
```

### commit-body

限制正文的写法：

- 有正文时，标题和正文之间空一行
- 正文只能是 `- ` 开头的列表（`* ` 开头也可以）；`Signed-off-by` 这类 trailer 行、`BREAKING CHANGE: ` / `BREAKING-CHANGE: ` 开头的 footer（Conventional Commits 规定，只认大写）不算正文
- 最多 5 条

```
refactor(lefthook-config): 规则按 hook 分目录

- 规则文件移到 src/pre-commit/、src/commit-msg/
- 测试检查目录名与 hook 一致
```

`git commit --fixup` / `--squash` 生成的提交：去掉 git 照抄的标题，剩下的部分（`amend! ` 的新信息、`squash! ` 附加的说明）按上面的规则检查。

`git revert` 生成的提交：git 写的 `This reverts commit <哈希>.` 不算正文，另加的说明按上面的规则检查。

「简单改动只写标题」「每条一句话」「不罗列文件名」需要判断，脚本查不出来，只写在 `fail_text` 里，被拦下时能看到。

::: details 设计取舍
为什么限制上限而不是要求写正文：实际遇到的问题是 AI 写得太多：改了一点小东西，正文就是一大段背景和动机。简单改动只写一行标题就够了。

为什么不按改动的文件数要求条目数：曾考虑过「改动超过 N 个文件必须逐条说明」，没有采用。文件数说明不了改动需不需要解释（30 个文件的重命名一行就够），agent 还会照着文件清单凑条目，信息量为零。

为什么上限不能配置：上限 5 条写死在脚本里，没有做成可配置：目前只有一个使用方，数值也还没验证过。需要时用 lefthook 的 `templates` 实现（使用方定义值）；`env` 做不到，它只能写在 job 上，使用方覆盖不了。
:::

### commit-no-co-author

提交信息里不加 `Co-Authored-By` 署名行。AI 工具默认会加。只拦 `Co-Authored-By:` 开头的行，`git commit -s` 加的 `Signed-off-by` 不拦。

### 为什么不用 commitlint {#why-not-commitlint}

- 规则只有三条，用 sh 脚本实现零依赖，每次提交不用多启动一个 Node 进程
- commitlint 的预设自带标题长度、大小写等额外规则，和这里的规则同时维护两套，迟早不一致
- commitizen 这类交互式工具只对人有用，而大部分提交来自 agent（总是用 `-m`）

## pre-push {#pre-push}

只查要推送的提交记录，不跑 lint、类型检查和测试，原因见 [设计理念](/design/git-hooks/principles#incremental)。需要在推送前跑别的检查的项目，可以在自己的 `lefthook.yml` 里加 pre-push job。

### linear-history

要推送的提交里不能有合并提交，提交历史保持一条直线。只看提交记录，不联网，一次约 0.03 秒。

- 为什么：合并提交多了，提交记录图交错在一起，`git log`、`git bisect` 都不好用。完整的做法（代码平台怎么设置、合并时选 rebase 还是 squash）见 [保持提交历史是一条直线](/guide/git-hooks/linear-history)
- 被拦下时：`git fetch origin && git rebase origin/main`，再重新推送。这个分支以前推送过时用 `git push --force-with-lease`
- 关掉：`pre-push` 下写 `exclude_tags: [linear-history]`

只报新增的，仓库里原来就有的合并提交不报：

| 推送什么                                     | 哪些算新增                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 主分支（`main`、`master`，或远端的默认分支） | 远端这个分支还没有的提交。功能分支里的合并提交就算已经用 `--no-verify` 推上去过，快进到主分支时也会拦下 |
| 其他分支                                     | 远端任何分支都没有的提交。从旧的发布分支拉出来的新分支，带过来的旧合并提交不报                          |
| 标签、删除分支、第一次推到空的远端           | 不检查                                                                                                  |

「远端有哪些提交」看的是本地的记录（上次 `git fetch`、`git push` 时的）。

::: details 设计取舍
为什么不在合并时就拦（`pre-merge-commit`）：有冲突的合并和 `git merge --no-verify` 不触发它；拦下之后仓库停在合并到一半的状态，再执行一次 `git commit` 就提交进去了。推送时看的是结果，合并提交不管怎么来的都查得到。

为什么不设 `git config merge.ff only`：`git merge --no-ff` 能绕过它，`git merge --squash` 却会被它误伤（分支已经分叉时直接报错）。

拦不住什么：`git push --no-verify`，和在代码平台的网页上点「合并」。所以要配合平台的设置。
:::
