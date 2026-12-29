# 包列表：构建时从 npm 拉取，描述和 README 读自 tarball

- 状态：试验中
- 日期：2026-11-16
- **2026-12-27 修订**：包改为公开发布到 npm，数据源从 GitLab 包注册表换成 npmjs.com，见 [修订](#revision-npm)

## 背景

希望在文档站上像 npmjs.com 一样列出 ruleo 的全部包，查看每个包的 README 和版本。

## 决策

- 「Packages」页面（`docs/packages/`）在**构建文档站时**拉取数据，生成纯静态的列表页和每个包的详情页；浏览器不请求 npm
- 列哪些包由仓库决定：`configs/`、`packages/` 下没写 `private` 的包，不另外维护名单（`docs/.vitepress/packages/config.ts`）
- 数据源抽象成接口（`source.ts`），目前只有 npm 实现（`npm.ts`）：每个包读一次 `GET https://registry.npmjs.org/<包名>`，里面有版本、发布时间、dist-tags、废弃信息和 tarball 地址；还没有发布过的包返回 404，跳过
- 描述、关键词、作者、依赖、README 等**从最新版本的 tarball 读**（`tarball.ts`），解析结果按 `name@version` 缓存在 `docs/node_modules/.cache/registry-packages/`
- README 在构建时用独立的 markdown-it + shiki 渲染（`readme.ts`），关闭原始 HTML，相对链接改写到源码仓库
- 列表页用 data loader（`loaders/packages.data.ts`），详情页用动态路由（`packages/[slug].paths.ts`），README 只进各自详情页的数据
- 连不上 npm 时：本地给一条警告、页面显示提示，文档站的其他部分照常；CI 里构建失败，避免部署一个空列表
- 页面组件里的图标用 unplugin-icons 按需引入 Iconify 图标（`~icons/图标集/名字`）

## 原因

- **为什么在构建时拉取，而不是浏览器实时请求**：页面保持纯静态，不依赖 npm 是否可用；README 也能在构建时渲染和高亮，浏览器不用加载 markdown 和高亮的代码
- **为什么读 tarball**：解包体积、文件数、`publishConfig` 改写后的 `exports` 以实际发布的内容为准，README 也和这个版本一致
- **为什么不用 VitePress 的 `createMarkdownRenderer` 渲染 README**：它是全局单例，在 paths 加载器里调用会改动整站的渲染器

## 代价与约束

- 列表是构建时的快照：发包后要重新构建文档站才会出现新版本，所以文档站在 `release` 成功后才发布，见 [文档站的修订](./docs-site#deploy)
- `docs/turbo.json` 中文档站的 `build` 关闭了缓存：包数据在仓库外，turbo 感知不到变化
- 构建文档站需要能访问 npm

## 修订：从 GitLab 换成 npm {#revision-npm}

2026-12-27。原先的前提是包发布在 GitLab 的私有注册表里，所以要用环境变量配 token，页面上还要教读者配 `.npmrc`。现在 ruleo 开源、包公开发布到 npm，这些都用不上了：删掉了 GitLab 数据源、三个 `GITLAB_*` 环境变量和「配置 registry」的弹窗。原来没有配置时 CI 构建直接失败，现在不需要任何配置。
