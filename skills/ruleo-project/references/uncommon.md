# 不常见需求放在哪

分层表里没有的目录（`workers/`、`directives/`、`plugins/`、`layouts/`、`assets/`）不受分层约束，可以按需新建。

## 目录

- [实时数据：WebSocket、SSE](#实时数据websocketsse)
- [上传进度、下载文件](#上传进度下载文件)
- [Web Worker](#web-worker)
- [逐帧动画、拖拽、canvas](#逐帧动画拖拽canvas)
- [第三方脚本和没有类型的库](#第三方脚本和没有类型的库)
- [权限和登录](#权限和登录)

## 实时数据：WebSocket、SSE

- 连接写在 `api/xxx-socket.ts`：只负责建连接、解析消息、返回关闭函数。它和 HTTP 请求一样是「和后端打交道」，所以属于 api 层
- `composables/useXxx.ts` 管生命周期：打开连接、断线重连、`onScopeDispose` 里关闭。要更新列表缓存时用 `queryClient.setQueryData`，`@tanstack/vue-query` 只能在这一层用
- 连接状态（连接中、已断开）作为 composable 的返回值交给组件，不要在组件里碰 `WebSocket`
- MSW 能模拟 WebSocket（`ws.link(...)`），写进 `mocks/`

## 上传进度、下载文件

- 要显示进度用 `api/http.ts` 的 `upload`，不要用 ky 的 `onUploadProgress`（HTTP/1.1 下请求直接失败，mock 测不出来）。它只发一个请求：分片、并发、暂停、重试、断点续传写在 `composables/` 里
- 直传云存储用 `createUpload(createHttp())` 另建一个，不带本项目的 token
- `api/http.ts` 里没有 `upload` 的老项目：对照模板的 `packages/http/src/create-upload.ts` 补上
- 下载：`http.get(...).blob()` 写在 `api/`，触发浏览器保存的 DOM 操作写在 `utils/`

## Web Worker

- worker 文件放 `src/workers/xxx.worker.ts`，用 `new Worker(new URL('../workers/xxx.worker.ts', import.meta.url), { type: 'module' })` 创建，由 composable 持有并在 `onScopeDispose` 里 `terminate()`
- 计算逻辑写成 `utils/` 里的纯函数，worker 只收发消息：jsdom 里没有 Worker，纯函数才测得到

## 逐帧动画、拖拽、canvas

- 先考虑 CSS transition、`<Transition>`、`element.animate()`；必须逐帧时用 `@ruleo/frame`，直接调 `requestAnimationFrame` 会被 lint 拦下
- 读 DOM 放 `frame.read`，写 DOM 放 `frame.render`；卸载时 `cancelFrame(同一个函数)`
- 动画要处理 `prefers-reduced-motion`，样式检查会报

## 第三方脚本和没有类型的库

- 加载脚本、初始化 SDK 写在 `src/plugins/xxx.ts`，全局变量的类型写在 `src/xxx.d.ts`
- 新依赖装在用到它的包里。发布不满 1 天的版本装不上、带安装脚本的依赖会让安装失败，都是供应链防护：告诉用户是哪个包，不要改 `pnpm-workspace.yaml`

## 权限和登录

- 页面用 `definePage({ meta: { … } })` 声明，meta 的类型在 `src/route-meta.d.ts` 里扩充 `RouteMeta`
- 守卫写在 `router/`，可以引用 store。按钮级权限写成 composable（`usePermission`）
