# 日常使用

接入之后不需要学新命令，照常 `git commit` 就行。

## 提交时会发生什么

每次 `git commit`，hooks 先检查暂存的文件，再检查提交信息。结果是下面三种之一：

| 结果       | 你看到什么                         | 要做什么             |
| ---------- | ---------------------------------- | -------------------- |
| 全部通过   | 没有任何输出，提交成功             | 不用做               |
| 自动修好了 | 没有任何输出，提交成功             | 不用做               |
| 被拦下     | 失败的那条规则的输出，提交没有完成 | 按提示处理后重新提交 |

「自动修好了」指 oxlint、ESLint、stylelint、Prettier 能自动修复的问题（import 排序、格式等）：修复的结果直接进入这次提交，所以提交进去的内容可能和你暂存时略有不同。

```mermaid
flowchart LR
  commit([git commit]) --> hooks{hooks 检查}
  hooks -->|全部通过| ok([提交成功<br/>没有输出])
  hooks -->|有能自动修的问题| fix[修复并重新暂存] --> ok
  hooks -->|有修不了的问题| fail([提交没有完成<br/>输出失败的规则和下一步])
  class ok ghGood
  class fail ghBad
```

## 读懂一次失败的输出 {#read-output}

被拦下时只输出失败的那条规则，输出分三部分。以提交信息不合格为例：

<figure class="gh-fig">
<div class="gh-term">
<div class="gh-part gh-part-1"><span>提交信息第一行不符合 Conventional Commits：test</span><span>第一行：一句完整的说明，哪里不符合</span></div>
<div class="gh-part gh-part-2"><span>可用的 type：feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert<br>exit status 1</span><span>中间：细节。具体的文件、行号、当前内容，或工具的原始输出</span></div>
<div class="gh-part gh-part-3"><span>🥊 conventional-commits: 提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页 (0.02 seconds)</span><span>最后一行：规则名和下一步执行什么</span></div>
</div>
<figcaption>用 <code>git commit -m 'test'</code> 提交时的输出</figcaption>
</figure>

先看最后一行就知道该做什么；需要定位问题时再看前面的细节。

在 VS Code 等 Git 客户端里提交时，弹窗只显示第一行，完整输出在客户端的 Git 日志里（VS Code：弹窗上的「显示命令输出」）。

<figure class="gh-fig">
<div class="gh-dialog">
<div class="gh-dialog-title">Git</div>
<div>提交信息第一行不符合 Conventional Commits：test</div>
<div class="gh-dialog-btns"><span class="gh-btn">打开 Git 日志</span><span class="gh-btn gh-btn-primary">显示命令输出</span><span class="gh-btn">取消</span></div>
</div>
<figcaption>示意图：VS Code 提交失败时的弹窗，正文只有输出的第一行</figcaption>
</figure>

## 被拦下之后 {#blocked}

1. 看最后一行的 `🥊 <规则名>: ...`，按它说的做
2. 能自动修的已经修好并暂存了，只需要处理剩下的问题
3. 重新 `git commit`

不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过，否则问题会随 push 进入团队共享的历史。确实认为规则不合理，就去改规则（这本身会触发 `risky-paths`，需要人确认），或在项目里用 `exclude_tags` [关掉它](./configuration#disable)。

### 常见的几种情况

| 被哪条规则拦下                                                                                                                                | 通常的原因                          | 怎么处理                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------ |
| [forbidden-files](/reference/git-hooks/rules#forbidden-files)                                                                                 | 暂存了 `.env` 或 `dist/`            | `git restore --staged <文件>`，必要时补充 `.gitignore` |
| [secrets](/reference/git-hooks/rules#secrets)                                                                                                 | 代码里有密钥、令牌                  | 从代码中移除，改为读环境变量                           |
| [lockfile](/reference/git-hooks/rules#lockfile)                                                                                               | 改了 `package.json` 没更新 lockfile | `pnpm install`，然后 `git add pnpm-lock.yaml`          |
| [oxlint / eslint](/reference/git-hooks/rules#oxlint-eslint)、[stylelint](/reference/git-hooks/rules#stylelint)                                | 有自动修不了的 lint 问题            | 按报错修改代码，`git add` 后重新提交                   |
| [format](/reference/git-hooks/rules#format)                                                                                                   | 文件有语法错误，Prettier 解析不了   | 修掉语法错误                                           |
| [typecheck](/reference/git-hooks/rules#typecheck)                                                                                             | 类型错误                            | 修类型错误，不要用 `any`、`@ts-ignore` 绕过            |
| [typecheck](/reference/git-hooks/rules#typecheck)                                                                                             | 要检查的包里有未暂存的改动          | 见下文 [只提交一部分改动](#partial)                    |
| [conventional-commits](/reference/git-hooks/rules#conventional-commits)、[commit-body](/reference/git-hooks/rules#commit-body) 等提交信息规则 | 提交信息格式不符                    | 按提示改提交信息                                       |
| [risky-paths](/reference/git-hooks/rules#risky-paths)                                                                                         | agent 提交里改了关键配置            | 见 [与 AI agent 协作](./ai-agents#risky-paths)         |

每条规则的完整说明见 [Git hooks 规则](/reference/git-hooks/rules)，更多情况见 [排错与常见问题](./faq)。

### 一次只会看到一类问题

检查是按顺序执行的，前面失败后面就不跑。所以可能修完一个 lint 错误重新提交，又冒出一个类型错误。原因见 [工作原理](/design/git-hooks/how-it-works#order)。

## 只提交一部分改动 {#partial}

- 只暂存了文件的一部分（`git add -p`）：可以放心提交。hooks 只处理暂存的部分，自动修复不会把你没打算提交的改动带进提交
- 同一个包里还有没暂存的文件：类型检查会报错并列出这些文件，因为它们会影响检查结果。二选一：

  ```sh
  git add <这些文件>                                   # 一起提交
  git stash push --keep-index --include-untracked     # 先收起来，提交后 git stash pop
  ```

  哪些文件算、为什么要这样，见 [工作原理](/design/git-hooks/how-it-works#unstaged)。

## 推送时不做本地检查 {#push}

hooks 没有挂 pre-push，`git push` 不会触发本地检查。提交时为了快而没检查的部分（测试、没被改动波及的包）由远端的 CI 流水线负责。

想在推送前自己确认一遍，手动运行项目的完整检查命令（如 `pnpm verify`）。

## 想看通过的规则输出了什么

默认只输出失败的规则。想确认某条规则是执行了还是被跳过了（比如「项目未使用 stylelint，跳过」），见 [配置与定制：查看完整输出](./configuration#output)。
