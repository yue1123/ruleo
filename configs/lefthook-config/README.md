# @ruleo/lefthook-config

共享的 Git hooks 配置（[lefthook](https://lefthook.dev)）。`git commit` 时只检查暂存的文件：能自动修复的直接修好，修不了的告诉你下一步做什么；`git push` 时检查有没有合并提交。完整的检查不在 hooks 里跑，交给 CI。

本文只是速查。完整的文档在文档站的「Git hooks」，源文件在仓库的 [`docs/guide/git-hooks/`](https://github.com/yue1123/ruleo/blob/main/docs/guide/git-hooks/index.md)，本地用 `pnpm docs:dev` 查看。

## 使用

1. 安装依赖：

   ```sh
   pnpm add -D lefthook@~2.2.2 @ruleo/lefthook-config
   ```

   再按项目实际使用的工具安装 `oxlint`、`eslint`、`stylelint`、`prettier`，需要密钥扫描时安装 `secretlint`（14 及以上，规则集已内置，不用另装 preset 包）：装了哪个就跑哪个。monorepo 推荐装 `turbo`。这些工具都要装在仓库根目录。

2. 在仓库根目录的 `lefthook.yml` 中引用入口：

   ```yaml
   extends:
     - node_modules/@ruleo/lefthook-config/lefthook.yml
   ```

3. 在根 `package.json` 加 `"prepare": "lefthook install && git config pull.rebase true"`（后半段让 `git pull` 不产生合并提交），再执行一次 `pnpm install`。

4. 在 GitHub / GitLab 上限制合并方式：`linear-history` 能被 `--no-verify` 跳过，见 [保持提交历史是一条直线](https://github.com/yue1123/ruleo/blob/main/docs/guide/git-hooks/linear-history.md)。

每一步的说明和注意事项见 [接入项目](https://github.com/yue1123/ruleo/blob/main/docs/guide/git-hooks/setup.md)。

## 规则

| 规则（`src/<hook>/*.yml`） | hook       | 做什么                                                                             | 判定逻辑                              | 会改文件 |
| -------------------------- | ---------- | ---------------------------------------------------------------------------------- | ------------------------------------- | -------- |
| `conflict-markers`         | pre-commit | 拦下带着冲突标记（`<<<<<<<`、`>>>>>>>`）的文件，只看这次新增的行                   | `src/scripts/conflict-markers.sh`     | 否       |
| `forbidden-files`          | pre-commit | 禁止提交 `.env.local`、`.env.*.local` 和 `dist/`（`.env`、`.env.<环境>` 可以提交） | glob（内联命令）                      | 否       |
| `secrets`                  | pre-commit | secretlint 扫描密钥、令牌（规则集 `src/config/secretlint.json`）                   | `src/scripts/secrets.sh`              | 否       |
| `risky-paths`              | pre-commit | 改动了关键配置（lint、tsconfig、hooks 等，按 glob 匹配），agent 提交时需人工确认   | `src/scripts/risky-paths.sh`          | 否       |
| `lockfile`                 | pre-commit | 改了 `package.json` 时确认 `pnpm-lock.yaml` 已更新并已暂存                         | `src/scripts/lockfile.sh`             | 否       |
| `oxlint`                   | pre-commit | `oxlint --fix` 检查并修复暂存的脚本文件，结果重新暂存                              | `src/scripts/oxlint.sh`               | 是       |
| `eslint`                   | pre-commit | `eslint --fix` 检查并修复暂存的脚本文件，结果重新暂存                              | `src/scripts/eslint.sh`               | 是       |
| `stylelint`                | pre-commit | `stylelint --fix` 检查并修复暂存的样式文件（含 `.vue`），结果重新暂存              | `src/scripts/stylelint.sh`            | 是       |
| `format`                   | pre-commit | `prettier --write` 格式化暂存文件，结果重新暂存                                    | `src/scripts/format.sh`               | 是       |
| `typecheck`                | pre-commit | 只对暂存改动所在的包和依赖它们的包跑 `typecheck` 脚本                              | `src/scripts/typecheck.sh`            | 否       |
| `conventional-commits`     | commit-msg | 第一行符合 Conventional Commits                                                    | `src/scripts/conventional-commits.sh` | 否       |
| `commit-body`              | commit-msg | 正文只能是「- 」列表、最多 5 条，标题下空一行；简单改动只写标题                    | `src/scripts/commit-body.sh`          | 否       |
| `commit-no-co-author`      | commit-msg | 不加 `Co-Authored-By` 等署名行                                                     | `src/scripts/commit-no-co-author.sh`  | 否       |
| `linear-history`           | pre-push   | 要推送的提交里不能有合并提交，历史保持一条直线（原来就有的不报）                   | `src/scripts/linear-history.sh`       | 否       |

pre-commit 的规则按上表顺序执行，前面失败就停止。每条规则的细节见 [规则参考](https://github.com/yue1123/ruleo/blob/main/docs/reference/git-hooks/rules.md)。

其他文件：

- `lefthook.yml`：入口，全局设置加上按顺序引入的规则
- `src/config/secretlint.json`：`secrets` 用的 secretlint 规则集
- `src/scripts/tool.sh`、`src/scripts/commit-message.sh`：脚本共用的函数库

## 定制

每条规则都带一个与文件同名的 tag，在使用方按 hook 关闭：

```yaml
pre-commit:
  exclude_tags: [lockfile]
commit-msg:
  exclude_tags: [commit-no-co-author]
pre-push:
  exclude_tags: [linear-history]
```

排除文件、加项目自己的规则和关键路径，见 [配置与定制](https://github.com/yue1123/ruleo/blob/main/docs/guide/git-hooks/configuration.md)。

## AI agent

agent 的提交改动了关键配置时会被 `risky-paths` 拦下（仓库的第一次提交、新包里新增的工具配置、新增的测试快照除外），用户看过暂存的改动后运行：

```sh
sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve
```

完整的流程见 [与 AI agent 协作](https://github.com/yue1123/ruleo/blob/main/docs/guide/git-hooks/ai-agents.md)。

`risky-paths` 只能拦下提交进仓库的改动：lefthook 会读没有提交的个人配置（如加进 `.gitignore` 的 `lefthook-local.yml`）和环境变量 `LEFTHOOK_CONFIG` 指定的配置，它们放在磁盘上就能改写或关掉 hooks，pre-commit 拦不住。完整的检查靠 CI。

## 开发

```sh
pnpm --filter @ruleo/lefthook-config test               # 配置结构、脚本、端到端三层测试
pnpm exec lefthook dump                                # 查看合并后的完整配置
pnpm exec lefthook run pre-commit --no-auto-install    # 手动触发 pre-commit
```

新增或修改规则的步骤、脚本约定和测试写法，见 [编写与测试规则](https://github.com/yue1123/ruleo/blob/main/docs/contributing/git-hooks.md)。
