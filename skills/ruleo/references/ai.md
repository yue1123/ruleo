# ai：同步团队的 AI 配置

团队的 rules、skills、MCP 服务和 hooks 放在一个单独的 git 仓库里，`ai` 把它们按各个工具的格式写进 Claude Code、Cursor、GitHub Copilot、Codex、Antigravity 读的位置。

## 日常

```sh
pnpm ruleo ai status            # 还差什么，不联网、不改文件。退出码 1 表示有差别，不是出错
pnpm ruleo ai pull --dry-run    # 拉取，列出会改什么
pnpm ruleo ai pull              # 写进去
```

报「先接入团队仓库」时，问用户仓库地址再接入，地址不要猜：

```sh
pnpm ruleo ai init git@git.example.com:team/ai.git
```

默认只给当前项目用；`--scope user` 写进家目录、对所有项目生效，用户要求时才用。

## 要用户决定的

| 情况                                | 怎么做                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 提示运行 `ai approve`               | 团队的 hook 或 skill 会在用户机器上执行命令。agent 运行会被拒绝，请用户在普通终端里运行 `pnpm ruleo ai approve`，看过再同意              |
| `pull` 说某个文件用户改过、没有覆盖 | 告诉用户有哪些。用户要团队的版本才加 `--force`，它会覆盖用户的改动                                                                       |
| `push` 要推到团队的远端仓库         | 先预览、给用户看过，同意以后才推，见下面                                                                                                 |
| 卸载                                | 没有终端时不提问，直接撤回**全部**工具的。先运行 `pnpm ruleo ai uninstall --dry-run`；只撤一个写 `pnpm ruleo ai uninstall --tool cursor` |

## 把改动推回团队

```sh
pnpm ruleo ai push --dry-run                                   # 改过的规则和 skill，列出 diff，不推
pnpm ruleo ai push .claude/skills/review --dry-run             # 新建的要写出路径
pnpm ruleo ai push --yes --message "docs: 补充提交规范"        # 用户同意以后
```

它推成一个新分支，不动默认分支，输出里有建合并请求的链接，交给用户。

- 推之前会查密钥，查到就拒绝，没有跳过的办法：去掉密钥再推
- `AGENTS.md` 里的规则、MCP 和 hook 推不回去，到团队仓库里改

## 其他

```sh
pnpm ruleo ai role                 # 有哪些角色、选了哪些
pnpm ruleo ai role web             # 换角色，下次 pull 生效
pnpm ruleo ai pin v1.2.0           # 固定在某个版本，pnpm ruleo ai unpin 解除
pnpm ruleo ai auto-sync            # 看自动同步开着没有，后面写 on 或 off 开关
pnpm ruleo ai install --tool cursor   # 把单独卸载过的工具加回来
```

当前项目和家目录都接入过时，`push`、`pin`、`unpin` 和改角色要写 `--scope workspace` 或 `--scope user`。

写进项目的文件不出现在 `git status` 里，不用提交。Codex 的规则例外：写在项目的 `AGENTS.md` 里，会显示为改动。
