# Git hooks

`@ruleo/lefthook-config` 是一套 Git hooks 配置，基于 [lefthook](https://lefthook.dev)。在你的项目里安装后，`git commit` 时会自动运行一组检查：只看暂存的文件，能自动修复的直接修好，修不了的告诉你下一步该做什么。

## 它解决什么问题

项目里通常已经有一条完整的检查命令（比如 `pnpm verify`：typecheck + lint + test），但它有两个问题：

1. 要靠人记得跑。提交前忘了跑，问题就进了提交历史。
2. 太慢，不适合每次提交都跑。它检查整个项目，每次 `git commit` 都等一遍不现实。

另外，越来越多的提交来自 AI agent。CLAUDE.md 之类文件里写的「改完必须跑 xxx」「改了依赖要更新 lockfile」，agent 多数时候会遵守，但不能保证。hooks 把这些约定写成检查，每次提交都会执行。

::: tip 有了 agent 的规则和 skill，为什么还要 hooks
CLAUDE.md、skill 和指令是写给模型读的，遵不遵守要看上下文和模型本身，换个会话就可能被跳过。它们告诉 agent 怎么做，hooks 则用脚本检查做的结果：

- 同样的改动每次都得到同样的结果，过没过看退出码
- 人和 agent 写的代码过同一套检查，没通过就提交不了，问题不会带到远端

:::

## 本地只查增量，完整检查交给 CI {#incremental}

代码推送到远端后就进入了团队共享的历史：别人会基于它开发，CI 和 review 要为它花时间，出了问题回滚也麻烦得多。所以最常见的问题在提交时就拦下：

- pre-commit 检查并修复暂存的文件，类型检查只查受影响的包
- commit-msg 检查提交信息

本地 hooks 只看这次提交的增量，几秒内完成。完整的检查（全量 typecheck、lint、test）不在本地 hooks 里跑，交给远端的 CI 流水线。

```mermaid
flowchart LR
  commit([git commit]) --> hooks[本地 hooks<br/>pre-commit、commit-msg<br/>只查这次提交的增量] --> push([git push]) --> ci[远端 CI<br/>完整检查]
  class hooks ghHit
```

## 特性

- 只检查这次提交的增量，所以提交很快
- oxlint、ESLint、stylelint、Prettier 自动修复，结果自动加回暂存区
- 每条规则失败时都写明下一步执行什么，人和 agent 读到的是同一份说明
- agent 改动 lint 配置、tsconfig、测试快照等关键配置时，要人确认后才能提交
- 装了哪个工具就跑哪个，不需要的规则按 tag 关掉
- 在 `lefthook.yml` 里写一行 `extends` 就用上全部规则，升级包即可拿到规则的更新
- 每条规则都有端到端测试，在临时仓库里执行真实的 `git commit`
