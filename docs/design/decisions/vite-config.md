# Vite 共享配置：做成插件 `conventions()`，不包装 `defineConfig`

- 状态：已采纳
- 日期：2026-11-15（2026-12-08 修订：新增 `fileRoutes`，vue-router 作为可选 peer；新增 `chunkReload`，往 `index.html` 注入内联脚本。2026-12-10 修订：`fileRoutes` 的路由名改成大驼峰并检查重名）

## 背景

以前的基建里有一个 Vite 共享配置包：包一层 `defineConfig`，内置 12 个默认开启的插件，缺插件时在启动阶段弹出选择框并执行 `pnpm add -D`，开关可以写在配置里、也可以写在环境变量里，还顺带把移动端调试、日志、rem 三段运行时脚本拼进 `index.html`。

放到「AI agent 和人一起写代码」的背景下，这种做法的问题在于：

- **生效的配置看不见**：使用方的 `vite.config.ts` 几乎是空的，实际开了哪些插件藏在 `node_modules` 里，agent 读配置推断不出行为，只能去翻源码
- **私有 API 替代了原生写法**：agent 对 Vite 原生配置最熟，换成 `internalPluginOverrides.html` 这类私有字段，猜错的概率变大
- **交互和副作用**：agent 和 CI 没有 TTY，启动时弹交互会卡住或被静默跳过；启动时改 `package.json` 也违背了 `risky-paths` 的思路
- **开关来源太多**：默认值、配置、环境变量三处都能开关，而且实现里环境变量开关从未生效过（`loadEnv` 没传前缀）

同时，Vite 配置和 ESLint / dependency-cruiser 不同：后两者是**约束**，agent 越多越需要硬规则兜底；Vite 配置是**能力**，项目之间真正相同的部分很少，agent 改原生配置也很顺手。抽成共享包真正的价值在于**和其他工具耦合的约定**：`@/` 别名在 tsconfig、Vite、Vitest、depcruise 里要一致，测试的 `globals` 要和 tsconfig 的 `vitest/globals`、ESLint 的 vitest 环境一致。这些地方漂移了，agent 发现不了，只会表现为「类型检查过了、运行时找不到模块」。

## 决策

新建 `packages/vite-config`（`@ruleo/vite-config`），提供两个**插件**而不是一层包装：

```ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({ plugins: [react(), conventions(), testing()] })
```

- 使用方用 Vite 原生的 `defineConfig`，框架插件自己写，agent 一眼能看出项目用的是什么
- **只补缺省值**：插件在 `config` 钩子里只返回用户没写过的字段（`config` 钩子的返回值会被深合并，而且标量以返回值为准，所以必须先看用户写了什么）
- **开关只有一个来源**：`conventions()` 的选项，`false` 关闭、`true` 用默认值、对象传选项；不读环境变量。临时开关由使用方显式写 `analyze: process.env.ANALYZE === '1'`
- 默认开启的约定：`paths`（打开 Vite 8 原生的 `resolve.tsconfigPaths`，别名只在 tsconfig 写）、`env`（环境变量解析成布尔值 / 数字 / JSON，并生成类型）、`metadata`（注入 `__APP_METADATA__`：版本号、构建时间、git commit）
- 默认关闭、按项目开启：`legacy`、`compression`、`analyze`。插件放在本包的 `dependencies` 里锁定版本，按需动态 import，没开启时不加载
- **2026-12-08 修订**：新增 `fileRoutes`（vue-router 5 的约定式路由，默认关闭），补上 `exclude: components/`、`dts: src/route-map.d.ts`、`caseSensitive: true` 三个默认值，让这些约定只在一处定义，和依赖检查、ESLint 的页面规则一致。和上一条不同，vue-router **不放 `dependencies`，而是可选的 peer**：生成路由的插件和运行时的路由库必须是同一份 vue-router，放进本包的 `dependencies` 可能和项目装的版本不一致；peer 由 pnpm 解析到项目自己装的那一份（试用项目里实测只有一份 vue-router）
- **2026-12-08 修订**：新增 `chunkReload`（默认开启，只在 build 时生效），往 `index.html` 注入一段内联脚本，旧 chunk 加载失败时自动刷新，做法来自 [Vite 官方文档](https://cn.vite.dev/guide/build#load-error-handling)。这和下文「运行时脚本不放进来」不矛盾：那几段是业务代码，可以作为普通的包在入口里引入；这一段只处理 Vite 自己的构建产物带来的问题（`vite:preloadError` 是 Vite 的事件），没有业务逻辑。监听其实也可以放进打包后的代码（由插件往入口里加一个模块），选内联是因为它不依赖入口的写法和框架、不多一个请求；代价是严格的 CSP 要放行它（用 nonce 的项目配 `html.cspNonce` 即可）、脚本要手写成 ES5。脚本保持 ES5、约 420 字节，行为在 `test/chunk-reload.test.ts` 里单独测试
- **2026-12-10 修订**：`fileRoutes` 的路由名默认改成大驼峰（vue-router 自带的 `getPascalCaseRouteName`，`users/[id].vue` → `UsersId`），模板里的跳转统一按名字写。默认的文件路径名（`'/users/[id]'`）不会重名，但带斜杠和方括号、index 页还要带结尾的 `/`，不好写也不好读。大驼峰会把不同的文件变成同一个名字（`users-id.vue` 和 `users/[id].vue`），vue-router 遇到同名路由时后加的悄悄替换先加的，已有项目升级时要换掉代码里的旧名字，或者写 `getRouteName: getFileBasedRouteName` 保留原来的名字（见参考页的「从文件路径名升级」）。写路由表前检查重名：build 和 dev 启动时报错；dev 运行中不能抛出（vue-router 在文件监听里写路由表，抛出会让 dev server 退出），改成终端打印、路由表模块里加一句 `console.error`。没用错误浮层：浏览器收到任何热更新都会关掉浮层，加页面时 vue-router 和 Tailwind 紧接着各发一次热更新，实测浮层留不住；在路由表模块的 transform 里抛出也不行，热更新加载失败时不显示浮层，路由表还会被清空
- **违反约定直接报错**，第一行写明怎么改：`resolve.alias` 与 tsconfig `paths` 重复、选项已开启又手写了同一个插件、`conventions()` 写了两次、选项名写错、跑测试时缺少 setup 文件
- `testing()` 不接受选项：默认值（jsdom、globals、`src/**/*.test.{ts,tsx}`、`./src/test-setup.ts`）都可以用原生的 `test` 字段改

## 原因

**为什么是插件不是包装**：包装（`defineConfig(...)` 返回一个函数）意味着使用方的配置要经过我们的合并逻辑，私有字段越加越多；插件则完全遵循 Vite 的配置模型，用户写的原生字段天然生效，配置文件读起来和普通 Vite 项目一样。

**为什么考虑过、但没有选「create 模板生成完整配置」**：最透明，但以后的升级要靠 agent 逐个项目迁移，约定一致也没有地方集中保证和测试。

**为什么不做的那些**：

- 不内置框架插件：Vue / React 插件是 agent 识别项目的第一线索
- 不做类型检查 / lint overlay（vite-plugin-checker）：和 `pnpm verify` 重复
- 不做 html 模板插件：停止维护，Vite 原生的 `transformIndexHtml` 够用
- 不做产物目录命名：Vite 默认的 `assets/[name]-[hash]` 够用
- 运行时脚本（移动端调试、日志、rem）不放进来：它们是浏览器里的业务代码，应当是能单独类型检查和测试的包，而不是构建时拼进 HTML 的字符串

## 代价与约束

- `env` 一开始用的是 `vite-plugin-env-parse`，审查时换成了本包自己的实现（`src/features/environment/`）：它生成的类型文件带 `/// <reference types="vite/client" />` 和 `any`，放进 `src/` 后依赖检查、lint 和 Prettier 都不通过；另外写文件前不建目录、写失败只打印日志，无法用 JSON 解析的值会被当作 JS 表达式求值，`.env.local` 的键也会写进要提交的类型文件，`exclude` 选项永远不生效。生成的声明带 `// prettier-ignore`，不论使用方的 Prettier 怎么配置都不会被改写，所以打印逻辑不用模仿 Prettier 的排版
- 生成的类型文件默认是 `src/environment.d.ts`：本仓库的 lint（`unicorn/name-replacements`）不允许 `env` 缩写
- `__APP_METADATA__` 的类型要由使用方在 tsconfig 的 `types` 里加 `@ruleo/vite-config/client`；写在 `src/` 的 `/// <reference>` 会被 depcruise 当成解析不到的依赖
- 依赖 Vite 8 原生的 `resolve.tsconfigPaths`，`peerDependencies` 要求 `vite ^8`
- `@vitejs/plugin-legacy` 把 `terser` 作为 peer，本包把 `terser` 放进 `dependencies` 满足它
