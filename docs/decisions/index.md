# 架构决策总览

这里记录项目里每个关键选型**为什么这么选**。代码能告诉你"是什么"，这里补上"为什么"和"代价是什么"。

| 主题                            | 结论                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Monorepo](./monorepo)          | pnpm workspace + Turborepo                                                                      |
| [TypeScript 配置](./typescript) | 固定 TS `~6.0`，strict + `noUncheckedIndexedAccess`，配置也用 TS，开启 `incremental`            |
| [Lint](./lint)                  | 规则只在 `@ruleo/eslint-config` 定义，oxlint 与 ESLint 分工执行                                  |
| [应用分层](./layering)          | 传统分层 + dependency-cruiser 强制依赖方向                                                      |
| [状态管理](./state)             | 服务端数据用 TanStack Query，客户端 UI 状态用 zustand                                           |
| [文档站](./docs-site)           | VitePress                                                                                       |
| [Git hooks](./git-hooks)        | lefthook，规则在 `@ruleo/lefthook-config`；pre-commit 检查暂存文件和受影响包的类型，暂未自动安装 |

## 怎么写一篇决策

新建 `docs/decisions/xxx.md`，并在 `docs/.vitepress/config.ts` 的 sidebar 中加上链接。建议按下面的结构写：

```md
# 标题（写结论，而不是问题）

- 状态：已采纳 / 试验中 / 已废弃（被 xxx 取代）
- 日期：YYYY-MM-DD

## 背景

遇到了什么问题，有哪些约束。

## 决策

选了什么，具体怎么落地（指向关键文件）。

## 原因

为什么选它，考虑过哪些备选、为什么没选。

## 代价与约束

这个选择带来的限制、需要遵守的规则、以后什么情况下应该重新评估。
```

决策被推翻时不要删除原文，把状态改为"已废弃"并链接到新的决策，保留演进过程。

## 本地预览

```sh
pnpm docs:dev     # 启动文档开发服务器
pnpm docs:build   # 构建静态站点到 docs/.vitepress/dist
```
