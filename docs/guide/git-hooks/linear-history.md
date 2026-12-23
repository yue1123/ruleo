# 保持提交历史是一条直线

主分支上不出现 `Merge branch 'main' into …` 这样的合并提交，每个提交依次排成一条线。`git log` 从上往下读就是改动的先后，`git bisect`、单独回滚某个提交也更简单。

约束分三层，**真正拦得住的是前两层**，本地 hooks 用 `--no-verify` 就能跳过，作用是让你早一点发现：

| 在哪里                      | 做什么                             | 怎么得到                    |
| --------------------------- | ---------------------------------- | --------------------------- |
| [代码平台的设置](#platform) | 合并请求只能用不产生合并提交的方式 | 仓库管理员设置一次          |
| [CI](#ci)                   | 合并请求里有合并提交时失败         | 用 GitLab 时加进流水线      |
| 本地 `git push`             | 要推送的提交里有合并提交时拦下     | 装了共享 hooks 就有，不用配 |

## 平时怎么做 {#daily}

同步主分支用 rebase，不用 merge：

```sh
git fetch origin
git rebase origin/main
git push --force-with-lease   # 这个分支以前推送过时才要强推
```

在分支里执行了 `git merge main` 也不要紧，推送时会被拦下：

```
要推送到 feat/users 的提交里有 1 个合并提交，提交历史要保持一条直线：
  a54dd6b Merge branch 'main' into feat/users

exit status 1
🥊 linear-history: 用 rebase 去掉合并提交：git fetch origin && git rebase origin/main（主分支不叫 main 时换成它的名字），再重新推送；这个分支以前推送过时用 git push --force-with-lease。以后同步主分支用 rebase，不用 merge (0.03 seconds)
```

照最后一行做就行：`git rebase` 会丢掉合并提交，把你的提交接到主分支后面。合并时解决过冲突的，可能要再解决一次。

::: warning 几个人共用一个分支时
rebase 会改写提交，强推之前先和同伴说一声。`--force-with-lease` 在远端有你没拉取过的提交时会拒绝推送，不要换成 `--force`。
:::

### `git pull` {#pull}

`git pull` 默认也可能产生合并提交。`prepare` 脚本里的 `git config pull.rebase true` 让它改用 rebase，只对这个仓库生效，见 [接入 Git hooks](./setup#scripts)。

设置之后，有没提交的改动时 `git pull` 会拒绝执行（`cannot pull with rebase: You have unstaged changes`）。先提交，或者用 `git pull --autostash` 让 git 自动收起来再放回去。

## 代码平台的设置 {#platform}

需要仓库管理员权限，每个仓库设置一次。

### GitHub {#github}

1. Settings → General → Pull Requests：取消勾选 **Allow merge commits**，保留 **Allow rebase merging** 和 **Allow squash merging**
2. 给主分支加保护规则（Branch protection 或 Ruleset），打开 [**Require linear history**](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)：合并提交推不进主分支，强推也不行

私有仓库能不能用保护规则可能和套餐有关，设置前先确认。用不了时照 GitLab 那样在 CI 里查。

### GitLab {#gitlab}

Settings → Merge requests：

1. **Merge method** 选 [**Fast-forward merge**](https://docs.gitlab.com/user/project/merge_requests/methods/)
2. **Squash commits when merging** 选 **Allow**，由提合并请求的人决定要不要合成一个
3. **Merge checks** 勾选 [**Pipelines must succeed**](https://docs.gitlab.com/user/project/merge_requests/auto_merge/)，再加上下面的 CI 检查

::: info 为什么 GitLab 还要在 CI 里查
快进合并只要求主分支能直接移到你的分支上。功能分支里执行过 `git merge main` 时它照样能快进，里面的合并提交会跟着进入主分支。
:::

## 用 GitLab 时加上 CI 检查 {#ci}

`linear-history.sh check <目标分支> [<提交>]` 检查这个提交比目标分支多出来的部分，有合并提交时退出码是 1：

```yaml
# .gitlab-ci.yml
linear-history:
  rules:
    - if: $CI_PIPELINE_SOURCE == 'merge_request_event'
  variables:
    # 要完整的提交记录：GitLab 默认只拉取最近的一部分，脚本查到浅克隆时会报错
    GIT_DEPTH: 0
  script:
    # 前面先照项目里其他任务的做法准备好 Node 和 pnpm
    - pnpm install --frozen-lockfile --ignore-scripts
    - git fetch origin "$CI_MERGE_REQUEST_TARGET_BRANCH_NAME"
    # 开了 merged results pipelines 时，CI_COMMIT_SHA 是 GitLab 临时生成的合并提交，要查源分支自己的
    - sh node_modules/@ruleo/lefthook-config/src/scripts/linear-history.sh check FETCH_HEAD "${CI_MERGE_REQUEST_SOURCE_BRANCH_SHA:-$CI_COMMIT_SHA}"
```

GitHub 打开 Require linear history 就够了，不用加。用不了这项设置时，在 `pull_request` 的任务里运行同一个脚本：`actions/checkout` 设 `fetch-depth: 0`，`<提交>` 写 <code v-pre>${{ github.event.pull_request.head.sha }}</code>，因为默认检出的是 GitHub 临时生成的合并提交。

## rebase 还是 squash {#rebase-or-squash}

两种都不产生合并提交，按分支里的提交选：

| 分支里的提交                             | 怎么合并                                         |
| ---------------------------------------- | ------------------------------------------------ |
| 每个都是独立、完整的改动                 | rebase（GitLab 是不勾 squash），原样排在主分支上 |
| 混着「修一下」「再改改」这样的零碎提交   | 先用 `git rebase -i origin/main` 整理，再 rebase |
| 整个分支只做了一件事，中间的提交没有价值 | squash，合成一个                                 |

squash 之后，`git blame`、`git bisect` 只能定位到合成的那一个提交，也没法单独回滚其中一项，所以不建议设成必选。

## 回滚 {#revert}

- 撤掉一个提交：`git revert <提交>`
- 撤掉一个功能的连续几个提交，合成一个回滚提交：

  ```sh
  git revert --no-commit <第一个提交>^..<最后一个提交>
  git commit -m 'revert: 撤掉用户列表页'
  ```

## 不需要这条约束 {#disable}

长期维护几个版本分支、分支之间经常互相合并的项目（如 Git Flow）不适合，关掉本地的检查：

```yaml
# lefthook.yml
pre-push:
  exclude_tags: [linear-history]
```

再去掉 `prepare` 里的 `git config pull.rebase true`；已经设置过的仓库运行 `git config --unset pull.rebase`。

## 下一步 {#next}

- 哪些合并提交会报、哪些不会：[Git hooks 规则：linear-history](/reference/git-hooks/rules#linear-history)
- 为什么挂在推送时：[架构决策：Git hooks](/design/decisions/git-hooks)
