# 与 AI agent 协作

人和 AI agent 的提交过的是同一套规则，看到的是同一份输出。只有一处不同：agent 改了关键配置时，提交会被拦下，等你确认。

## 你不需要往提示词里写任何东西 {#no-prompt}

每条规则失败时，最后一行都写了下一步做什么。agent 读报错就能改对，CLAUDE.md 这类说明文件里不用再写一遍：

```
🥊 lockfile: pnpm-lock.yaml 与 package.json 不一致：运行 pnpm install 后 git add pnpm-lock.yaml (0.22 seconds)
```

有些要求脚本判断不了（比如「简单改动只写一行标题」），只写在这一行里，agent 要被拦下一次才会读到。

::: info 有了给 agent 的说明，为什么还要 hooks
CLAUDE.md 是写给模型读的，换个会话就可能被跳过。hooks 用脚本检查做出来的结果，没通过就提交不了。详见 [设计总览](/design/#checks-over-docs)。
:::

## 关键配置要人确认（risky-paths） {#risky-paths}

agent 被检查拦住时，最省事的办法是去改检查本身：关掉一条 lint 规则、放宽 tsconfig、往 ignore 文件里加一行、更新快照让测试通过。这类改动只有一两行，混在大的 diff 里很难发现，所以单独拦下来让你先看。

生成的项目里，这些文件算关键配置：

- `tsconfig.json`、`tsconfig.app.json`、`tsconfig.node.json`
- `eslint.config.ts`、`.oxlintrc.json`、`stylelint.config.ts`、`.dependency-cruiser.ts`
- `.prettierrc`、`.prettierignore`、`lefthook.yml`
- `pnpm-workspace.yaml`：依赖的 [供应链防护](/design/decisions/supply-chain)
- 项目里以后有了也算：其他 ignore 文件（如 `.stylelintignore`）、`.claude/settings*.json`、测试快照 `__snapshots__/`

`vite.config.ts`、`package.json` 和 `src/` 下的代码不算。人提交时不拦；仓库的第一次提交、新建一个包时带的配置、新增的测试快照也不用确认。完整的列表见 [Git hooks 规则：risky-paths](/reference/git-hooks/rules#risky-paths)。

### 被拦下之后 {#approve}

```mermaid
sequenceDiagram
  participant A as agent
  participant H as hooks
  participant U as 你
  A->>H: git commit（暂存区里改了 tsconfig.json）
  H-->>A: 阻断，输出清单和下一步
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

agent 看到的输出：

```
本次更改了以下关键配置，需要人工确认：eslint.config.ts、tsconfig.json
  eslint.config.ts（+4 -1）
  tsconfig.json（+1 -0）

exit status 1
🥊 risky-paths: 本次更改了关键配置（清单见上方），需要人工确认：能去掉的先去掉（修代码，不要放宽检查）；确实需要的，停下来把清单和每处的理由告诉用户，由用户运行 sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve 后再重新提交。不要自己运行 approve (0.09 seconds)
```

最后一行就是给 agent 的指示。它把清单和理由告诉你之后，你看过暂存的改动，运行：

```sh
sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve
```

这条命令会列出要重点看的关键配置和暂存区的全部改动，然后记下确认。在 Claude Code 里可以用 `!` 前缀直接运行。

你确认的是当时暂存区的内容。之后哪怕多改一行，都要重新确认，agent 没法在你确认之后再往里加东西。

## 怎么知道提交者是 agent {#detect}

自动识别，不用配置。按顺序看这些环境变量：

| 环境变量            | 谁设的                                                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LEFTHOOK_AGENT`    | 你手动指定，比下面的都优先：`1` 是 agent，`0` 是人                                                                                                                                                         |
| `AI_AGENT`          | 几个工具共同的约定：Claude Code、[VS Code 里的 agent](https://github.com/microsoft/vscode/blob/8791bb7b117c5cb6c4c7a55e51668ed14a0f6dc0/src/vs/platform/chat/common/aiAgentEnv.ts#L12-L24)                 |
| `CLAUDECODE`        | [Claude Code](https://code.claude.com/docs/en/env-vars)                                                                                                                                                    |
| `CURSOR_AGENT`      | [Cursor](https://cursor.com/docs/agent/tools/terminal.md) 的编辑器和 CLI                                                                                                                                   |
| `CODEX_CI`          | [Codex](https://github.com/openai/codex/blob/b0e2a7c8fc160e6bd1fead67665ae899b671854f/codex-rs/core/src/unified_exec/process_manager.rs#L103)                                                              |
| `COPILOT_CLI`       | [Copilot CLI](https://github.com/github/copilot-cli/blob/dbd7932d17edc8a8d17c0784eded8b73a65e1ba9/changelog.md?plain=1#L5641)                                                                              |
| `COPILOT_AGENT`     | [VS Code 里的 Copilot](https://github.com/microsoft/vscode/blob/8791bb7b117c5cb6c4c7a55e51668ed14a0f6dc0/src/vs/workbench/contrib/terminalContrib/chatAgentTools/browser/toolTerminalCreator.ts#L151-L161) |
| `ANTIGRAVITY_AGENT` | Antigravity。官方文档没写，是在它发布的程序里看到的，[使用者贴的环境变量](https://github.com/google-antigravity/antigravity-cli/issues/1927)里也有                                                         |

这些是 2026-12-16 查的文档和源码，除了 Claude Code 没有逐个实测。

::: details 查过、没有用的

- `CURSOR_TRACE_ID`、`ANTIGRAVITY_CLI_ALIAS`、`TERM_PROGRAM`：说的是在哪个编辑器里，你自己敲命令时也有
- `CODEX_SANDBOX`、`CURSOR_SANDBOX`：只有开了沙箱才有
- `CODEX_THREAD_ID`：你在 Codex 里用 `!` 运行的命令也有，`CODEX_CI` 没有
- `AGENT`：各家含义不一样
- GitHub 上的 Copilot 云端 agent、Cursor 的云端 agent：没找到官方说明，可能和本地的一样，不能确定
  :::

有两种情况你会被当成 agent：在 Claude Code 里用 `!` 前缀亲自提交，环境变量是继承来的；在 agent 打开的终端里敲命令，VS Code 的 Agents 窗口里打开的终端都算。这时换一个普通的终端，或者加上 `LEFTHOOK_AGENT=0`：

```sh
! LEFTHOOK_AGENT=0 git commit -m 'chore: 更新 tsconfig'
```

## 可选：让 agent 第一次就做对 {#optional}

### 写进 agent 说明的约定 {#conventions}

项目已经有给 agent 的说明（CLAUDE.md 之类）时，可以加上这两条：

- hook 失败时按最后一行的提示修复，不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过
- 被 `risky-paths` 拦下时先尝试去掉这些改动；确实需要的，停下来把清单和理由告诉用户，由用户运行 `approve`

### 在 agent 一侧禁止跳过 {#deny}

hooks 能被 `git commit --no-verify` 跳过，`approve` 也只是一条 agent 能运行的命令。这些只能在 agent 一侧限制。以 Claude Code 为例，在项目的 `.claude/settings.json` 里写：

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

## hooks 挡不住什么 {#limits}

做了上面的限制，换一种写法调用脚本还是能绕过。这套机制只拦得住 agent 顺手走的捷径，不是安全边界。推送之后还有人 review 和 CI。
