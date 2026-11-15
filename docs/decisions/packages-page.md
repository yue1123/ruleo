# 包列表：构建时从 GitLab 拉取，描述和 README 读自 tarball

- 状态：试验中
- 日期：2026-11-16

## 背景

团队的 npm 包发布在 GitLab 的包注册表里，希望在文档站上像 npmjs.com 一样列出全部包、查看每个包的 README 和版本。包是私有的，访问 GitLab API 需要 token；文档站本身也是私有的，能看文档的人都能访问这些包。

## 决策

- 「Packages」页面（`docs/packages/`）在**构建文档站时**从 GitLab 拉取数据，生成纯静态的列表页和每个包的详情页；浏览器不请求 GitLab
- 数据源抽象成接口（`docs/.vitepress/packages/source.ts`），目前只有 GitLab 实现（`gitlab.ts`）：
  - 包和版本：`GET /groups/:id/packages?package_type=npm`
  - dist-tags、废弃信息、tarball 地址：group 级 npm 端点 `GET /groups/:id/-/packages/npm/:name`
  - 项目的文档站（详情页侧栏的「文档」）：`GET /projects/:id/pages`，有部署记录（`deployments` 非空）才显示；没部署过的项目也会返回 200 和一个 url，不能据此判断
- 描述、关键词、作者、依赖、README 等**从最新版本的 tarball 读**（`tarball.ts`），解析结果按 `name@version` 缓存在 `docs/node_modules/.cache/registry-packages/`
- README 在构建时用独立的 markdown-it + shiki 渲染（`readme.ts`），关闭原始 HTML，相对链接改写到源码仓库
- 列表页用 data loader（`loaders/packages.data.ts`），详情页用动态路由（`packages/[slug].paths.ts`），README 只进各自详情页的数据
- 配置来自环境变量 `GITLAB_API_URL`、`GITLAB_PACKAGES_GROUP`、`GITLAB_PACKAGES_TOKEN`（本地写在 `docs/.env.local`）；没有配置时本地显示提示，CI 中构建失败
- 页面组件里的图标用 unplugin-icons 按需引入 Iconify 图标（`~icons/图标集/名字`）

## 原因

- **为什么在构建时拉取，而不是浏览器实时请求**：包是私有的，浏览器请求必须带 token，token 写进前端代码后，任何能打开页面的人都能拿到它，而它能读的不只是这几个包。页面也能保持纯静态，不依赖 GitLab 是否可用
- **为什么读 tarball**：GitLab 只保存 npm 的精简元数据（abbreviated version object），packument 里没有 description 和 README（实测返回的字段只有 `name`、`versions`、`dist-tags`），不随 GitLab 版本变化
- **为什么不用 VitePress 的 `createMarkdownRenderer` 渲染 README**：它是全局单例，在 paths 加载器里调用会改动整站的渲染器
- 考虑过的备选：
  - 读者用自己的 GitLab 账号 OAuth 登录后由浏览器请求：权限天然正确、能看到实时数据，但要做登录流程，目前没有实时的需求
  - 加一个持有 token 的后端代理：文档站不再是纯静态，要多维护一个服务

## 代价与约束

- 列表是构建时的快照：发包后要重新构建文档站才会出现新版本。触发方式：发布流水线结束后用 `trigger:` 触发文档站的部署流水线，再加每天一次的定时构建兜底
- `docs/turbo.json` 中文档站的 `build` 关闭了缓存（包数据在仓库外，turbo 感知不到变化），并声明了上面三个环境变量（Turborepo 2 默认只把声明过的变量传给任务）
- 构建需要能访问 GitLab API；token 至少要有 `read_api` 权限，在 CI 中配置为 masked 变量
- 读取 Pages 设置要求 token 在项目中有 Maintainer 权限；权限不够时不报错，只是不显示「文档」链接（构建时给出一条警告）
- 下载量等 GitLab 不提供的数据无法展示
- 以后如果包改发到 npmjs.com 或 Verdaccio，新增一个数据源实现即可，页面和类型不用改；如果出现「发完包立刻要看到」的需求，重新评估 OAuth 方案
