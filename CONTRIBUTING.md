# 参与贡献

欢迎提 issue 和 PR。项目还在实验阶段，改动比较大时先开 issue 说明想法，免得做完了方向不合适。

## 报告问题

- 用 [bug 报告](https://github.com/yue1123/ruleo/issues/new?template=bug.yml) 的模板提。`ruleo` 命令自己出错时，运行 `ruleo bug` 会整理好环境和报错内容，提交前看一遍有没有不想公开的信息
- 安全问题不要开公开的 issue，见 [SECURITY.md](SECURITY.md)

## 提交改动

需要 Node 24（见 `.nvmrc`）和 Corepack：

```sh
corepack enable
pnpm install         # 同时装上 Git hooks
pnpm lint:fix        # 自动修复大部分 lint 问题
pnpm verify          # 改完代码必须跑：类型检查、lint、依赖检查、Knip、测试
```

- 仓库结构、测试怎么写：[在仓库里开发](docs/contributing/index.md)。改某个包之前先看它在 [`docs/contributing/`](docs/contributing/) 里的维护页
- 改了规则、选项、报错文字或命令，同步 `docs/` 里对应的页面
- 改动影响使用者时，运行 `pnpm changeset` 写一份变更说明，和代码一起提交，见 [发版](docs/contributing/release.md)。只改文档、测试的不用写
- 提交信息用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)，如 `fix(eslint-config): …`。提交时 hooks 会检查
- hook 拦住提交时按提示修，不要用 `--no-verify` 跳过。`risky-paths` 拦下的是关键配置的改动，确实需要时在 PR 里说明理由

提交的代码按本仓库的 [MIT 许可证](LICENSE) 发布。
