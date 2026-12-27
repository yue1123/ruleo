# Git hooks

`@ruleo/lefthook-config` 管提交这一关：每次 `git commit` 时检查暂存的文件和提交信息，能自动修的直接修好，修不了的告诉你下一步做什么；`git push` 时再看一眼提交记录里有没有合并提交。14 条规则都在包里，项目里只有三行配置。

## 项目里的配置 {#config}

::: code-group

```yaml [lefthook.yml]
# 通用规则来自 @ruleo/lefthook-config，这里只放本项目特有的配置
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

```json [package.json（节选）]
{
  "scripts": {
    "prepare": "lefthook install && git config pull.rebase true"
  }
}
```

:::

`create-ruleo` 生成的项目已经带上这两处。已有的项目见 [接入 Git hooks](./setup)。

- `extends`：引用包里的全部规则。项目自己的调整写在它下面，见 [配置与定制](./configuration)
- `prepare`：每次 `pnpm install` 之后把 hooks 装进 `.git/hooks`，并让这个仓库的 `git pull` 用 rebase，不产生合并提交

::: info 为什么用 lefthook
[lefthook](https://lefthook.dev) 一个工具就做了 husky 加 lint-staged 的事，配置还能 `extends`，所以规则可以放在包里，项目只留一行引用。详见 [架构决策：Git hooks](/design/decisions/git-hooks)。
:::

## 提交时检查什么 {#what}

按下面的顺序执行，有一条失败就停下：

| 检查什么       | 具体是                                                         |
| -------------- | -------------------------------------------------------------- |
| 冲突           | 没处理完、还带着 `<<<<<<<` 标记的文件                          |
| 不该提交的文件 | `.env.local` 这类本地配置和 `dist/`；[密钥扫描](./faq#secrets) |
| 关键配置       | [AI agent](./ai-agents) 改了 lint 配置、tsconfig 时等人确认    |
| lockfile       | 改了 `package.json` 时，确认 `pnpm-lock.yaml` 也更新了         |
| lint 和格式    | oxlint、ESLint、Stylelint、Prettier，能修的自动修好            |
| 类型           | 类型检查，查整个项目                                           |
| 提交信息       | 标题写成 `type: 描述`，正文只能是短列表                        |

lint 和格式化修好的内容直接进入这次提交，其余检查不改文件。

推送时只有一条：要推送的提交里不能有合并提交，见 [保持提交历史是一条直线](./linear-history)。

14 条规则各自的细节见 [Git hooks 规则](/reference/git-hooks/rules)。

## 它怎么运行 {#incremental}

```mermaid
flowchart LR
  commit([git commit]) --> hooks[本地 hooks<br/>只查这次提交的增量<br/>几秒] --> push([git push<br/>只查有没有合并提交]) --> ci[CI<br/>pnpm verify，完整检查]
  class hooks ghHit
```

- lint 和格式化只看这次暂存的文件，所以很快。全部通过时不输出任何内容
- 测试和依赖检查在提交和推送时都不跑。完整的检查靠 `pnpm verify` 和 CI，见 [日常开发流程](../workflow#matrix)

## 日常使用 {#daily}

不用学新命令，照常提交：

```sh
git add -A
git commit -m 'feat: 新增用户列表页'
pnpm exec lefthook dump   # 想确认规则都在时，看合并后的完整配置
```

被拦下时，输出的最后一行是规则名和下一步做什么，照它说的做，见 [日常使用](./daily-use)。

## 下一步 {#next}

- 提交被拦下了：[日常使用](./daily-use)
- 推送被拦下了、怎么设置代码平台：[保持提交历史是一条直线](./linear-history)
- 想关掉一条规则、加自己的规则：[配置与定制](./configuration)
- 项目里有 AI agent 在写代码：[与 AI agent 协作](./ai-agents)
