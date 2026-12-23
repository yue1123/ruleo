# Vite

`@ruleo/vite-config` 管 Vite 和 Vitest 里每个项目都要重复写一遍的配置：路径别名、环境变量的类型、版本信息、发版后旧页面白屏、测试环境。项目的 `vite.config.ts` 里只多了一个插件。

## 项目里的配置 {#config}

::: code-group

```ts [vite.config.ts]
/// <reference types="vitest/config" />
// 约定（路径别名读 tsconfig、环境变量类型、构建元数据、测试默认值）来自 @ruleo/vite-config，
// 这里只写本应用自己的配置；第一行给 test 字段带上类型

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [vue(), conventions()],
})
```

```ts [src/test-setup.ts]
// 由 @ruleo/vite-config 的 conventions() 默认加载（testing 选项）：给 expect 加上 toBeInTheDocument 等 DOM 断言

import '@testing-library/jest-dom/vitest'
```

:::

`create-ruleo` 生成的项目已经带上这两个文件和 `dev`、`build`、`test` 脚本。已有的项目见 [接入 Vite](./setup)。

- `vue()`：框架插件自己写。React 项目写 `react()`
- `conventions()`：路径别名、环境变量、构建元数据、发版后自动刷新、Vitest 的默认值这几项约定。测试配置也读这个文件，没有单独的 `vitest.config.ts`
- 第一行的 `/// <reference types="vitest/config" />`：让 `test` 字段有类型，是 Vitest 官方的写法

配合它们的 `tsconfig.json` 见 [认识生成的项目](../project#typescript)。

::: info 为什么做成插件
`defineConfig` 仍然来自 `vite`，没有再包一层。配置文件读起来和普通的 Vite 项目一样，Vite 官方文档里的写法都能直接用。详见 [架构决策：Vite 共享配置](/design/decisions/vite-config)。
:::

## 它替你做了什么 {#what}

### 路径别名 {#paths}

`@/` 只在 `tsconfig.json` 的 `paths` 里写一次，几个工具读的都是这一处：

```mermaid
flowchart LR
  paths[tsconfig.json 的 paths] --> tsc[类型检查]
  paths --> vite[Vite：dev 和 build]
  paths --> vitest[Vitest：测试]
  paths --> dep[依赖检查]
  class paths ghHit
```

所以 `vite.config.ts` 里不用写 `resolve.alias`，再写一份 `@` 会直接报错。

### 带类型的环境变量 {#env}

`.env` 里的值按内容解析，类型自动生成。比如 `false` 是布尔值，而 Vite 默认把它当成字符串 `"false"`，放进 `if` 里永远成立：

::: code-group

```sh [.env]
# 是否开启接口 mock
VITE_ENABLE_MOCK=false
# 列表每页条数
VITE_PAGE_SIZE=20
VITE_APP_TITLE=订单后台
```

```ts [src/environment.d.ts（自动生成）]
// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新
/* eslint @typescript-eslint/naming-convention: "off", jsdoc/no-multi-asterisks: "off" -- 属性名和注释照 .env 里的原样写 */

// prettier-ignore
interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  /** 是否开启接口 mock */
  readonly VITE_ENABLE_MOCK: boolean
  /** 列表每页条数 */
  readonly VITE_PAGE_SIZE: number
}

// 只认上面写出来的变量，名字写错时类型检查报错。不在 .env 里的变量，在自己的 .d.ts 里补进 ImportMetaEnv
// prettier-ignore
interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}
```

:::

刚生成的项目里没有 `.env`。加了变量后运行 `pnpm dev`、`pnpm build` 或 `pnpm test`，`src/environment.d.ts` 随之生成，这个文件要提交。解析规则见 [conventions() 选项：env](/reference/vite/conventions#env)。

::: warning 提交 `.env` 会被 Git hooks 拦下
`.env` 和 `.env.*`（`.env.example` 除外）里常有密钥，提交时会被拦下。确实要提交时见 [Git hooks 常见问题](../git-hooks/faq#env)。
:::

### 构建元数据 {#metadata}

全局常量 `__APP_METADATA__` 里有版本号、构建时间和 git commit，排查线上问题时用它确认跑的是哪个版本：

```ts
const { version, buildTime, commit } = __APP_METADATA__
```

刚生成的项目里 `version` 是 `0.0.0`，`commit` 是 `undefined`，原因见 [常见问题](./faq#metadata)。

### 测试默认值 {#testing}

`conventions()` 给 Vitest 补上四个默认值（`testing` 选项）：

- `environment: 'jsdom'`：测试里有 DOM，可以挂载组件
- `globals: true`：`describe`、`it`、`expect` 不用 import
- `include`：只运行 `src/**/*.test.{ts,tsx}`，测试放在源文件旁边
- `setupFiles`：每个测试文件之前先运行 `src/test-setup.ts`，引入 DOM 断言

`*.spec.ts` 和 `tests/` 目录下的测试默认不会运行，怎么改见 [conventions() 选项：testing](/reference/vite/conventions#testing)。

### 发版后旧页面不白屏 {#chunk-reload}

页面按路由拆成多个文件，发新版时旧文件会被删掉。还开着旧页面的用户切换路由，加载的是已经不存在的旧文件，页面白屏。`pnpm build` 时往 `index.html` 里注入了一段小脚本：这类加载失败时自动刷新一次页面，换成新版；刷新出来的页面又失败就不再刷新，让错误照常报出来，不会循环刷新。问题和做法来自 Vite 官方文档的 [Load Error Handling](https://cn.vite.dev/guide/build#load-error-handling)。

::: warning 部署时 `index.html` 要配 `Cache-Control: no-cache`
否则刷新后浏览器用的还是缓存里的旧 `index.html`，旧文件照样找不到。这一步在服务器或 CDN 上配置，工具管不到。
:::

开了 `legacy` 时 IE 11 不会自动刷新，项目的 CSP 不允许内联脚本时要给它放行（用 nonce 的项目配上 Vite 的 `html.cspNonce` 即可），详见 [conventions() 选项：chunkReload](/reference/vite/conventions#chunk-reload)。

### 多语言图片 {#i18n-images}

带文字的图片每种语言要换一张时用。项目里没有 `src/assets/i18n/` 目录时它什么都不做，用法见 [多语言图片](../tailwind#i18n-images)。

## 它怎么运行 {#how}

`conventions()` 随 `pnpm dev`、`pnpm build`、`pnpm test` 运行，编辑器里和 `git commit` 时不检查。启动时做两件事：

**只补缺省值。** 你写的原生字段一律生效。比如纯逻辑的项目不需要 DOM：

```ts
// …import 不变

export default defineConfig({
  plugins: [vue(), conventions()],
  test: { environment: 'node' }, // 不会被改回 jsdom
})
```

**违反约定直接报错。** 别名写了两处、同一个插件加了两次、选项名拼错时，一启动就失败，报错的第一行就是改法。

## 日常使用 {#daily}

```sh
pnpm dev     # 启动开发服务器
pnpm build   # 构建到 dist/
pnpm test    # 跑一遍测试
```

旧浏览器兼容、预压缩、体积分析默认关闭，用到时在 [conventions() 选项](/reference/vite/conventions) 里打开，不用另装插件。

## 下一步 {#next}

- 报错了：[处理 Vite 报错](./fixing)
- 查某个选项或默认值：[conventions() 选项](/reference/vite/conventions)
- 不报错，但结果和预期不一样：[Vite 常见问题](./faq)
