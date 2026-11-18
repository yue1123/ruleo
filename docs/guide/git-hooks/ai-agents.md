# 与 AI agent 协作

hooks 对人和 agent 用同一套规则、同一份输出，只有一处行为不同：改动关键配置时，agent 的提交要人确认后才能通过。

|                                 | 人提交             | agent 提交       |
| ------------------------------- | ------------------ | ---------------- |
| 执行哪些规则                    | 全部               | 全部             |
| 失败时的输出                    | 相同               | 相同             |
| 改动了关键配置（`risky-paths`） | 只打印提示，不阻断 | 阻断，直到人确认 |

## 你不需要往提示词里写任何东西 {#no-prompt}

每条规则的 `fail_text` 就是给 agent 的说明，CLAUDE.md 等提示词文件里不用再写一遍：被拦下时，agent 读报错就知道下一步执行什么。

```
pnpm-lock.yaml 与 package.json 不一致：运行 pnpm install 后 git add pnpm-lock.yaml
```

代价是：需要判断的要求（比如「简单改动只写一行标题」）hook 查不出来，agent 要被拦下一次才看到。

::: details 为什么不提供一个 init 命令往 CLAUDE.md 里写说明
曾经考虑过让共享包提供一个 init 命令，往使用方的 CLAUDE.md 里写一段说明，最后没有这样做：

- 侵入使用方的文件
- 只对特定的 agent 工具有效
- 同一份说明要在规则和提示词两处维护，迟早不一致

规则和说明写在同一个文件里，换任何 agent 工具都有效。
:::

## 关键配置的人工确认（risky-paths） {#risky-paths}

### 防的是「顺手放宽检查」

agent 被检查拦住时，一种常见的「捷径」是去改检查本身：关掉一条 lint 规则、放宽 tsconfig、往 ignore 文件里加一行、更新快照让测试通过。这类改动往往只有一两行，混在几百行的 diff 里很难被注意到。

人 review 的时间有限，应该先看这些改动。所以 `risky-paths` 把改动了关键配置的提交单独标出来：人提交只打印提示，agent 提交则阻断，直到人确认。

关键配置的列表见 [Git hooks 规则：risky-paths](/reference/git-hooks/rules#risky-paths)。

### 被拦下之后 {#approve}

```mermaid
sequenceDiagram
  participant A as agent
  participant H as hooks
  participant U as 你
  A->>H: git commit（暂存区里改了 tsconfig.json）
  H-->>A: 阻断，返回 fail_text
  A->>U: 去不掉的改动：列出清单和理由
  U->>H: 看过暂存的改动后运行 approve
  Note over H: 记下暂存区内容的 hash
  A->>H: 再次 git commit
  alt 暂存区没有变化
    H-->>A: hash 一致，通过
  else 确认之后暂存区又变了
    H-->>A: hash 不一致，再次阻断
  end
```

被拦下时，报错第一行就是命中的文件（最多列 3 个，多的写总数；VS Code 等 Git 客户端的弹窗只显示这一行），下面再逐个列出，带暂存改动的增删行数：

```
本次更改了以下关键配置，需要人工确认：tsconfig.json、eslint.config.ts
  tsconfig.json（+1 -1）
  eslint.config.ts（+2 -0）
```

agent 看到的 `fail_text` 要求它：

1. 能去掉的先去掉，改代码让检查通过
2. 确实需要的，停下来把清单和每处的理由告诉用户
3. 不要自己运行确认命令

你看过暂存的改动后运行：

```sh
sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve
```

它先列出「本次更改了以下关键配置」（应该重点看的几处），再列出暂存区的全部改动（`git diff --cached --stat`，不经过分页器，不会停在 `(END)` 等你按键），然后记下确认。多个关键路径 job 时（如使用方另加的 `risky-paths-local`），先拦下的 job 之后的 job 不再执行，单独列出的只有那个 job 命中的文件，其余的仍在全部改动里。在 Claude Code 里可以用 `!` 前缀直接运行。之后 agent 再提交就能通过。

### 确认绑定的是暂存区内容

确认记下的是当前暂存区内容的 hash，而不是「允许下一次提交」。之后暂存区有任何变化，哪怕多改一行，确认也会失效，要重新确认。这样用户确认的就是最终提交的那份改动，agent 没法在确认之后再往里塞东西。

所以 `risky-paths` 排在会修改暂存区的 lint、format 之前（见 [工作原理](/design/git-hooks/how-it-works#order)）。

## 怎么知道提交者是 agent {#detect}

规则自动识别，使用方不用配置。按顺序看这些环境变量：

| 环境变量         | 含义                                                     |
| ---------------- | -------------------------------------------------------- |
| `LEFTHOOK_AGENT` | 手动指定：`1` = agent，`0` = 人                          |
| `AI_AGENT`       | agent 工具自动设置（Claude Code 会设置；其他工具未验证） |
| `CLAUDECODE`     | Claude Code 自动设置                                     |

在 Claude Code 里用 `!` 前缀亲自提交时，环境变量是继承来的，也会被当成 agent。这时设置 `LEFTHOOK_AGENT=0`：

```sh
! LEFTHOOK_AGENT=0 git commit -m 'chore: 更新 tsconfig'
```

::: details 为什么用环境变量区分，而不是另给 agent 一份配置
曾经的做法是给 agent 一份额外的配置文件（叠加 `exclude_tags`、关掉颜色），通过 `LEFTHOOK_CONFIG` 切换。问题是被 extends 的配置会覆盖使用方自己写的 `exclude_tags`，使用方关掉的规则在 agent 那边又开了。改成规则内部读环境变量后，所有人共用一份配置。
:::

## 可选：让 agent 第一次就做对

下面两项都不是必需的，按需采用。

### 写进 agent 说明的约定 {#conventions}

如果项目本来就有给 agent 的说明（CLAUDE.md 之类），可以加上这两条，让 agent 第一次就按预期处理：

- hook 失败时按 `fail_text` 修复，不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过
- 被 `risky-paths` 拦下时先尝试去掉这些改动；确实需要的，停下来把清单和理由告诉用户，由用户运行 `approve`

### 在 agent 一侧禁止跳过 {#deny}

hook 能被 `git commit --no-verify` 或 `LEFTHOOK=0` 跳过，`approve` 也只是一条 agent 能运行的命令。这些只能在 agent 一侧限制。以 Claude Code 为例，在项目的 `.claude/settings.json` 里禁止 agent 自己运行 `approve` 和跳过 hooks：

```json
{
  "permissions": {
    "deny": [
      "Bash(sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve:*)",
      "Bash(git commit --no-verify:*)"
    ]
  }
}
```

## hook 挡不住什么 {#limits}

即便做了上面的限制，换一种写法调用脚本还是能绕过。这套机制只能拦住 agent 顺手走的捷径，拦不住有意的绕过，不是安全边界。推送之后还有人 review 和 CI。
