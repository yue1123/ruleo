# Git hooks 常见问题

提交被拦下、想知道怎么读输出和处理，先看 [日常使用：被拦下之后](./daily-use#blocked)。

## 安装与生效 {#install}

### 提交时什么都没输出，hooks 生效了吗？

全部通过时 hooks 本来就不输出。确认是否装上：

```sh
ls .git/hooks/pre-commit                 # 存在说明已安装
pnpm exec lefthook dump                  # 查看合并后的配置
```

没有装上的话，检查根 `package.json` 里有没有 `"prepare": "lefthook install"`（见 [快速开始](./setup#auto-install)），然后重新 `pnpm install`，或直接运行 `pnpm exec lefthook install`。

### `pnpm install` 报 `not a git repository`

`prepare` 里的 `lefthook install` 在 git 仓库之外会失败，常见于 Docker 构建。这类环境用 `pnpm install --ignore-scripts`。

### 提示「项目未使用 xxx，跳过」或「未安装 xxx」

- 「未使用，跳过」：项目没装这个工具，也没有使用它的迹象，属于正常情况。只在 [完整输出](./configuration#output) 里看得到
- 「未安装 xxx，但根目录 package.json 中声明了它」：依赖没装，运行 `pnpm install`

## 提交被拦下 {#commit}

### typecheck 报「要检查的包里有未暂存的改动或未跟踪的文件」

把这些文件一起 `git add`，或者先 stash 起来。具体命令见 [日常使用：只提交一部分改动](./daily-use#partial)，原因见 [工作原理](/design/git-hooks/how-it-works#unstaged)。

### 只修了一个 lint 错误，又冒出类型错误

pre-commit 按顺序执行，前面失败后面就不跑，所以一次只看到一类问题。为什么不能并行，见 [工作原理](/design/git-hooks/how-it-works#order)。

### 我认为规则不合理，可以跳过吗？

不要跳过。规则不合理时去改规则，或在项目里关掉它，见 [日常使用：被拦下之后](./daily-use#blocked)。

## AI agent 相关 {#agent}

### 在 Claude Code 里用 `!` 亲自提交，被 risky-paths 拦下

环境变量继承自 Claude Code，被当成了 agent。加上 `LEFTHOOK_AGENT=0`：

```sh
! LEFTHOOK_AGENT=0 git commit -m '...'
```

识别 agent 的方式见 [与 AI agent 协作](./ai-agents#detect)。

### approve 之后还是被拦下

确认绑定的是暂存区内容的 hash。确认之后暂存区有任何变化（包括 agent 又改了一行）都会失效，看过新的改动后重新 `approve`。详见 [与 AI agent 协作](./ai-agents#risky-paths)。

## 配置不生效 {#config}

### 改了 `lefthook.yml` 没生效

- `extends` 的路径相对于**仓库根目录**，写错时被静默忽略。用 `pnpm exec lefthook dump` 看合并结果
- 在使用方覆盖不了共享入口的 `output` 和共享规则的 `glob`：被 extends 的文件优先级更高。见 [配置与定制](./configuration)

### `lefthook validate` 报错，但运行正常

多半是写了只有部分字段的同名 job 来覆盖共享规则。改用 hook 级别的 `exclude_tags` / `exclude`。

## 已知的局限 {#limits}

速度与流程：

- `piped: true` 一次只报一类问题
- 改动 TS 文件的提交会多花几秒做类型检查；太慢时用 `exclude_tags: [typecheck]` 关掉，交给 CI
- 只提交一部分改动时，如果其余改动落在要检查的包里，typecheck 会要求先 stash 它们

查不出来的情况：

- 测试、depcheck、没被改动波及的包不在 hooks 里检查，要靠 CI 的完整检查
- 没装 secretlint 时不做密钥扫描，也不会提示
- `risky-paths` 查不出删除关键配置文件：lefthook 的文件列表里没有被删除的文件
- `risky-paths` 放行新包里新增的工具配置：新建一个包、在里面写宽松的配置，不需要确认
- `risky-paths` 放行仓库的第一次提交：`git init` 后第一次提交里的宽松配置不需要确认
- 删除测试文件没有检查：lint 看不到被删的文件
- 需要判断的要求（简单改动只写标题、每条一句话）hook 查不出来，只能写在 `fail_text` 里提醒
- hooks 可以被 `--no-verify` 跳过，不是对抗性的安全边界

写死的和未验证的：

- `commit-body` 的上限（5 条）写死在脚本里，不能配置
- 自动识别 agent 只在 Claude Code 上验证过
- 只在 macOS 上测试过，Windows 未实测
