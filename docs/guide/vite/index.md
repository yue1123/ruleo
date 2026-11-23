# Vite

`@ruleo/vite-config` 管 Vite 和 Vitest 里每个项目都要重复写一遍的配置：路径别名、环境变量的类型、版本信息、测试环境。项目的 `vite.config.ts` 里只多了两个插件。

## 项目里的配置 {#config}

::: code-group

```ts [vite.config.ts]
// 约定（路径别名读 tsconfig、环境变量类型、构建元数据）和测试默认值来自 @ruleo/vite-config，
// 这里只写本应用自己的配置

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [vue(), conventions(), testing()],
})
```

```ts [src/test-setup.ts]
// 由 @ruleo/vite-config 的 testing() 默认加载：给 expect 加上 toBeInTheDocument 等 DOM 断言

import '@testing-library/jest-dom/vitest'
```

:::

`create-ruleo` 生成的项目已经带上这两个文件和 `dev`、`build`、`test` 脚本。已有的项目见 [接入 Vite](./setup)。

- `vue()`：框架插件自己写。React 项目写 `react()`
- `conventions()`：路径别名、环境变量、构建元数据这几项约定
- `testing()`：Vitest 的默认值。测试配置也读这个文件，没有单独的 `vitest.config.ts`

配合它们的 `tsconfig.json` 见 [认识生成的项目](../project#typescript)。

::: info 为什么做成两个插件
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

// prettier-ignore
interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  /** 是否开启接口 mock */
  readonly VITE_ENABLE_MOCK: boolean
  /** 列表每页条数 */
  readonly VITE_PAGE_SIZE: number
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

`testing()` 给 Vitest 补上四个默认值：

- `environment: 'jsdom'`：测试里有 DOM，可以挂载组件
- `globals: true`：`describe`、`it`、`expect` 不用 import
- `include`：只运行 `src/**/*.test.{ts,tsx}`，测试放在源文件旁边
- `setupFiles`：每个测试文件之前先运行 `src/test-setup.ts`，引入 DOM 断言

`*.spec.ts` 和 `tests/` 目录下的测试默认不会运行，怎么改见 [testing() 默认值](/reference/vite/testing)。

### 多语言图片 {#i18n-images}

带文字的图片每种语言要换一张时用。项目里没有 `src/assets/i18n/` 目录时它什么都不做，用法见 [多语言图片](../tailwind#i18n-images)。

## 它怎么运行 {#how}

两个插件随 `pnpm dev`、`pnpm build`、`pnpm test` 运行，编辑器里和 `git commit` 时不检查。启动时做两件事：

**只补缺省值。** 你写的原生字段一律生效。比如纯逻辑的项目不需要 DOM：

```ts
/// <reference types="vitest/config" />
// …import 不变

export default defineConfig({
  plugins: [vue(), conventions(), testing()],
  test: { environment: 'node' }, // 不会被改回 jsdom
})
```

第一行是 Vitest 要求的，没有它 TypeScript 不认识 `test` 字段，见 [常见问题](./faq#test-type)。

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
- 查某个选项或默认值：[conventions() 选项](/reference/vite/conventions)、[testing() 默认值](/reference/vite/testing)
- 不报错，但结果和预期不一样：[Vite 常见问题](./faq)
