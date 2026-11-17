# 文档站：VitePress

- 状态：试验中
- 日期：2026-11-04

## 背景

架构选型的原因需要有地方沉淀，并且以后要能对外出文档。文档应该和代码放在同一个仓库，随代码一起评审、一起演进。

## 决策

- 在根目录新增 `docs/`，作为 workspace 包 `@ruleo/docs`，使用 VitePress
- 架构决策写在 `docs/design/decisions/`，格式见[总览](./)
- 根目录命令：`pnpm docs:dev`、`pnpm docs:build`
- `docs/.vitepress/config.ts` 与其他配置文件一样用 TS 编写，接入 typecheck 和 lint

## 原因

- 内容就是 Markdown，写作门槛低，AI 生成和修改也很方便。
- 基于 Vite，和主应用工具链同源，启动快、配置少。
- 默认主题自带导航、侧栏、搜索、暗色模式，满足"以后出文档"的需求，不需要自己搭站点。

## 代价与约束

- 暂时选用，后续如果需要更复杂的文档能力（多版本、API 文档自动生成等）再评估。
- 新增页面要手动更新 `config.ts` 的 sidebar。
