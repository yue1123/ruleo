# 日常使用

照常 `git commit` 就行。这一页讲提交时会发生什么、被拦下之后怎么办。

## 提交时会发生什么 {#what-happens}

```mermaid
flowchart LR
  commit([git commit]) --> hooks{hooks 检查}
  hooks -->|全部通过| ok([提交成功<br/>没有输出])
  hooks -->|有能自动修的问题| fix[修复并重新暂存] --> ok
  hooks -->|有修不了的问题| fail([提交没有完成<br/>输出失败的规则和下一步])
  class ok ghGood
  class fail ghBad
```

- 通过时没有任何输出。想知道每条规则跑了没有，见 [查看完整输出](./configuration#output)
- 自动修复（import 排序、格式等）的结果直接进入这次提交，所以提交进去的内容可能和你暂存时略有不同

## 读懂一次失败的输出 {#read-output}

被拦下时只输出失败的那条规则，分三部分。以提交信息不合格为例：

<figure class="gh-fig">
<div class="gh-term">
<div class="gh-part gh-part-1"><span>提交信息第一行不符合 Conventional Commits：test</span><span>第一行：一句完整的说明，哪里不符合</span></div>
<div class="gh-part gh-part-2"><span>可用的 type：feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert<br>exit status 1</span><span>中间：细节。具体的文件、行号、当前内容，或工具的原始输出</span></div>
<div class="gh-part gh-part-3"><span>🥊 conventional-commits: 提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页 (0.03 seconds)</span><span>最后一行：规则名和下一步执行什么</span></div>
</div>
<figcaption>用 <code>git commit -m 'test'</code> 提交时的输出</figcaption>
</figure>

在 VS Code 等 Git 客户端里提交时，弹窗只显示第一行。完整输出在客户端的 Git 日志里（VS Code：弹窗上的「显示命令输出」）。

## 被拦下之后 {#blocked}

1. 看最后一行的 `🥊 <规则名>: ...`，按它说的做。需要定位问题时再看前面的细节
2. 能自动修的已经修好并暂存了，只需要处理剩下的问题
3. 重新 `git add`，再 `git commit`

规则按顺序执行，前面失败后面就不跑。所以修完一个 lint 错误重新提交，可能又冒出一个类型错误。

不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过。规则不适合项目时，在配置里 [关掉它](./configuration#disable)。

### 常见的几种情况 {#common}

| 被哪条规则拦下     | 通常的原因                                  | 怎么处理                                                      |
| ------------------ | ------------------------------------------- | ------------------------------------------------------------- |
| `conflict-markers` | 冲突没处理完就 `git add` 了                 | 合并两边，删掉 `<<<<<<<` 等标记，重新 `git add`               |
| `forbidden-files`  | 暂存了 `.env.local` 或 `dist/`              | `git restore --staged <文件>`，另见 [`.env.local`](./faq#env) |
| `lockfile`         | 改了 `package.json` 没更新或没暂存 lockfile | `pnpm install`，然后 `git add pnpm-lock.yaml`                 |
| `oxlint`、`eslint` | 有自动修不了的 lint 问题                    | 见 [处理 ESLint 报错](../eslint/fixing)                       |
| `stylelint`        | 有自动修不了的样式问题                      | 见 [处理 Stylelint 报错](../stylelint/fixing)                 |
| `format`           | 文件有语法错误，Prettier 解析不了           | 修掉语法错误                                                  |
| `typecheck`        | 类型错误，或项目里还有没暂存的文件          | 修类型错误；后一种见 [只提交一部分改动](#partial)             |
| 提交信息的三条规则 | 提交信息格式不符                            | 见 [提交信息怎么写](#commit-message)                          |
| `risky-paths`      | AI agent 的提交里改了关键配置               | 见 [与 AI agent 协作](./ai-agents#risky-paths)                |
| `linear-history`   | 推送的分支里合并过主分支                    | 见 [推送时只查合并提交](#push)                                |

每条规则的完整说明见 [Git hooks 规则](/reference/git-hooks/rules)。

## 提交信息怎么写 {#commit-message}

标题写成 `type: 描述`，简单改动只写这一行。改动涉及多处时，空一行，用 `- ` 开头的短句列出改了哪几点，最多 5 条：

```
refactor: 拆分用户列表页

- 表格和筛选栏拆成两个组件
- 请求逻辑移到 composables
```

正文里不能有大段说明，也不要加 `Co-Authored-By` 署名行。可用的 type 和更多例子见 [Git hooks 规则](/reference/git-hooks/rules#commit-msg)。

::: info 为什么限制正文的长度
实际遇到的问题是 AI 写得太多：改一点小东西，也附上一大段背景和动机。所以规则限制的是上限，正文可以不写。详见 [架构决策：Git hooks](/design/decisions/git-hooks)。
:::

## 只提交一部分改动 {#partial}

只暂存了文件的一部分（`git add -p`）时可以放心提交：hooks 只处理暂存的部分，自动修复不会把你没打算提交的改动带进去。

这次提交里有 `ts`、`vue`、`json` 文件，而项目里（monorepo 里是受影响的包里）还有别的这类文件没暂存或没跟踪时，提交会被类型检查拦下：

```
要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：
  src/utils/money.ts
把它们 git add 进这次提交；或先 git stash push --keep-index --include-untracked 收起来，提交后 git stash pop

exit status 1
🥊 typecheck: 按上面的报错修复类型错误后重新 git add，不要用 any、@ts-ignore 绕过；报的是未暂存的改动时，按第一行下面的提示处理 (0.03 seconds)
```

这时不用管最后一行说的类型错误，照第一行下面的提示二选一：

```sh
git add src/utils/money.ts                         # 一起提交
git stash push --keep-index --include-untracked    # 先收起来，提交后 git stash pop
```

::: info 为什么不能带着没暂存的文件提交
类型检查读的是磁盘上的文件，不是暂存区。没暂存的修复能让有问题的提交通过，写了一半的文件能让没问题的提交被拦下。详见 [工作原理](/design/git-hooks/how-it-works#unstaged)。
:::

## 推送时只查合并提交 {#push}

`git push` 时只看要推送的提交里有没有合并提交，有就拦下（规则 `linear-history`）。同步主分支用 rebase，不用 merge：

```sh
git fetch origin
git rebase origin/main
```

被拦下时也是运行这两条，再重新推送，见 [保持提交历史是一条直线](./linear-history#daily)。

测试和依赖检查在提交、推送时都不跑，推送前自己跑一次 `pnpm verify`。
