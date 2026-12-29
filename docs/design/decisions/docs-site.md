# 文档站：VitePress

- 状态：试验中
- 日期：2026-11-04
- **2026-12-29 修订**：由 CI 自动发布到 GitHub Pages，见 [修订](#deploy)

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

## 修订：自动发布到 GitHub Pages {#deploy}

2026-12-29。仓库已经公开，文档站由 `.github/workflows/docs.yml` 发布到 <https://yue1123.github.io/ruleo/>。

- **为什么用 GitHub Pages**：仓库和 CI 都在 GitHub 上，不用另外注册服务，也不用保管 token
- **为什么等 `release` 成功后才发布，不直接在提交时发**：`release` 会先跑完整检查，没过的内容不上线；「Packages」页是构建时从 npm 拉的，等发完包再构建才有新版本。`main` 上每次提交都会跑 `release`，所以只要这一个触发条件
- **为什么不并进 `release.yml`**：发布 Pages 的 job 需要 `id-token` 权限，而 npm 的可信发布按 `release.yml` 这个文件名放行。放在一起，就多了一个能冒名发包的 job

代价：

- `release` 因为和文档无关的原因失败时，文档也不更新，要修好或者手动运行 `docs`
- 站点在子路径 `/ruleo/` 下，组件里的站内链接要用 `withBase()`。换成自己的域名时，把 `config.ts` 的 `base` 改回 `/`
