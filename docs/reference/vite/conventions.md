# 约定详解

`conventions()` 有十个选项，前六个默认开启，后四个默认关闭：

| 选项                           | 默认 | 一句话                                                         |
| ------------------------------ | ---- | -------------------------------------------------------------- |
| [`paths`](#paths)              | 开启 | 路径别名只在 tsconfig 的 `paths` 里写                          |
| [`env`](#env)                  | 开启 | 环境变量解析成布尔值、数字、JSON，并自动生成类型               |
| [`metadata`](#metadata)        | 开启 | 注入全局常量 `__APP_METADATA__`：版本号、构建时间、git commit  |
| [`i18nImages`](#i18n-images)   | 开启 | 按语言目录生成多语言图片的 `bg-i18n-*` 和 `i18nImage()`        |
| [`chunkReload`](#chunk-reload) | 开启 | 发版后旧 chunk 加载失败时自动刷新页面，只在 build 时生效       |
| [`testing`](#testing)          | 开启 | 给 Vitest 补上默认值：jsdom、globals、测试文件位置、setup 文件 |
| [`legacy`](#legacy)            | 关闭 | 兼容不支持现代 JS 的旧浏览器                                   |
| [`compression`](#compression)  | 关闭 | 构建时额外产出 `.gz` / `.br`                                   |
| [`analyze`](#analyze)          | 关闭 | 构建时生成产物体积分析报告                                     |
| [`fileRoutes`](#file-routes)   | 关闭 | Vue 的约定式路由：按 `src/pages/` 的目录结构生成路由           |

每个选项写 `false` 关闭、`true` 用默认值开启。`env`、`i18nImages`、`legacy`、`compression`、`analyze`、`fileRoutes` 还可以写对象，同时开启并传入选项：

```ts
conventions({
  metadata: false,
  legacy: { targets: ['chrome >= 64'] },
  compression: true,
})
```

选项名写错、或者给只接受开关的选项（`paths`、`metadata`、`chunkReload`、`testing`）传了对象，会直接报错，不会被忽略。

## `paths`：路径别名只写在 tsconfig 里 {#paths}

**为什么**：别名同时写在 tsconfig 的 `paths` 和 `vite.config.ts` 的 `resolve.alias` 里，是两份需要手动同步的配置。改了一处忘了另一处，编辑器、`tsc` 和 Vite 就会把同一个 `@/xxx` 解析到不同的文件：类型检查通过，打包结果却不对，很难发现。

**做了什么**：

1. 打开 Vite 8 原生的 `resolve.tsconfigPaths`，Vite 直接读取 tsconfig 的 `paths`，`vite.config.ts` 里不用再写别名
2. 检查你写的 `resolve.alias`，和 `paths` 重复的直接报错。tsconfig 通过 `references` 引用的其他 tsconfig（如 create-vue 的 `tsconfig.app.json`）也会读取
3. Vue 项目检查 tsconfig 的 `include` 有没有覆盖 `.vue` 文件，没覆盖就报错（见下文）

下面这些都算重复（tsconfig 里有 `"@/*": ["./src/*"]`）：

```ts
resolve: {
  alias: {
    '@': '/src',                // 覆盖了整个 @/*
    '@/components': '/src/ui',  // 落在 @/* 的范围内，@/components/Button 两边会解析到不同的地方
  },
}
// 正则写法同理：/^@\//、/^@\/components\//
```

和 `paths` 无关的别名不受影响，比如 `lodash: 'lodash-es'`。

### Vue 项目的 include 要写上 `.vue` {#vue-include}

Vite 只对 tsconfig 的 `include` / `files` 覆盖到的文件应用 `paths`。`"src"`、`"src/**/*"`、不写 `include` 这几种写法都只匹配 `.ts` / `.tsx` 等 TypeScript 文件，**不包括 `.vue`**，只有写明扩展名的模式（`"src/**/*.vue"`）才行：

```json
{
  "include": ["src", "src/**/*.vue"]
}
```

漏写时 `.vue` 里的 `import { x } from '@/stores/counter'` 在开发、测试、构建时都解析不到，而 vue-tsc 的类型检查照常通过，很难查。所以插件列表里有 `@vitejs/plugin-vue` 时，`pnpm dev`、`pnpm test`、`pnpm build` 启动时会让 Vite 实际解析一次：同一个别名，从 `.ts` 文件能解析、从 `.vue` 文件不能，就报错并给出要加的 `include`（见 [处理报错](/guide/vite/fixing#vue-include)）。

看不出该用哪个别名来试时不检查，比如 `paths` 写在被 `extends` 的文件里、别名指向的目录不存在。

**怎么改**：别名写进 tsconfig 的 `paths`，删掉 `vite.config.ts` 里的那条。确实要让 Vite 和 TypeScript 解析到不同的地方（极少见）时，写 `paths: false`：不再打开 `tsconfigPaths`，也不再检查，别名完全由你自己配置。

## `env`：带类型的环境变量 {#env}

**为什么**：Vite 里 `import.meta.env` 的值全是字符串。`.env` 里写 `VITE_ENABLE_MOCK=false`，代码里 `if (import.meta.env.VITE_ENABLE_MOCK)` 永远成立；每页条数要 `Number(...)`，JSON 配置要 `JSON.parse(...)`，散落在各处。它们的类型也要在 `ImportMetaEnv` 里手写，和 `.env` 经常对不上。

### 值会被解析

以这两个文件为例：

```sh
# .env
# 是否开启接口 mock
VITE_ENABLE_MOCK=false
# 列表每页条数
VITE_PAGE_SIZE=20
VITE_APP_TITLE=订单后台
```

```sh
# .env.production
# 接口地址和重试次数
VITE_API={"baseURL":"https://api.example.com","retry":3}
```

代码里拿到的是解析后的值：

```ts
console.log(
  import.meta.env.VITE_ENABLE_MOCK,
  import.meta.env.VITE_PAGE_SIZE,
  import.meta.env.VITE_API,
)
```

`pnpm build` 后，产物里是这样的（实际运行得到）：

<!-- prettier-ignore -->
```js
console.log(false, 20, {
	"baseURL": "https://api.example.com",
	"retry": 3
});
```

解析规则：

| `.env` 里写                            | 代码里得到                                                       |
| -------------------------------------- | ---------------------------------------------------------------- |
| `true` / `false`                       | 布尔值                                                           |
| `20`、`-1`、`0.5`                      | 数字                                                             |
| `1.10`、`0123`、超出安全整数范围的数字 | **字符串**：转成数字会丢信息（`1.10` 会变成 `1.1`），所以不转    |
| `Infinity`、`NaN`                      | **字符串**：JSON 里没有这两个值，转成数字后写进产物会变成 `null` |
| `{"a":1}`、`[1,2]`（合法 JSON）        | 对象 / 数组                                                      |
| `{ a: 1 }`（不是合法 JSON）            | 字符串，不会被当作 JS 代码执行                                   |
| 其他                                   | 字符串，和 Vite 默认一样                                         |

dev、build 里 `import.meta.env.X` 和整个 `import.meta.env` 对象都是解析后的值。

Vitest 里 `import.meta.env.X` 的值和构建结果一致，但有两点不同：

- **整个 `import.meta.env` 对象、方括号取值（`import.meta.env['VITE_X']`）仍是字符串**：Vitest 从 `process.env` 取这些值，`process.env` 只能存字符串（`false` 是 `"false"`，对象是 `"[object Object]"`）。测试里要用解析后的值时写成 `import.meta.env.VITE_X`
- **非字符串的变量在转换代码时就换成了字面量**，和构建时一样，所以 `vi.stubEnv('VITE_X', ...)` 改不了它们。要在测试里换值，把读取环境变量的地方包成函数再 `vi.mock`

::: info 为什么 Vitest 里要单独处理
Vitest 不按 `define` 替换 `import.meta.env.*`，而是把这些 `define` 挪进 `process.env`，值随之变成字符串：`VITE_FLAG=false` 读出来是 `"false"`，判断为真。所以 Vitest 里由 `env` 自己把 `import.meta.env.X` 换成字面量，测试和产物里拿到的是同一个值。
:::

变量名要能写成 `import.meta.env.X`（字母、数字、下划线），`VITE_A-B` 这种名字 Vite 构建时就会拒绝，这里提前报错并给出改法（见 [处理报错](/guide/vite/fixing#environment-name)）。

### 类型自动生成

`pnpm dev`、`pnpm build` 时，会根据 `.env` 文件生成 `src/environment.d.ts`；`pnpm test` 不改写它，内容过期时报错（见 [处理报错](/guide/vite/fixing#generated-stale)）。上面两个文件生成的是（实际运行得到）：

```ts
// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新
/* eslint @typescript-eslint/naming-convention: "off", jsdoc/no-multi-asterisks: "off" -- 属性名和注释照 .env 里的原样写 */

// prettier-ignore
interface ImportMetaEnv {
  /** 接口地址和重试次数 */
  readonly VITE_API: {
    readonly baseURL: string
    readonly retry: number
  }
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

- **变量上方的 `#` 注释**会成为类型的说明，编辑器里悬停能看到
- **名字写错会报错**：`import.meta.env.VITE_PAGESIZE` 会被类型检查拦下，并提示是不是想写 `VITE_PAGE_SIZE`。Vite 默认把没声明的变量当成 `any`，生成的文件里打开了 Vite 的 `strictImportMetaEnv`。只由 CI 或 `*.local` 给的变量，见 [常见问题](/guide/vite/faq#env-local)
- **读所有要提交的 `.env` 文件**：`.env`、`.env.development`、`.env.production`、`.env.example` 等，所以 `VITE_API` 虽然只在 production 里有，类型里也有它
- **不读 `*.local`**：`.env.local` 是个人的本地配置，不提交，它的变量不会进入要提交的类型文件。需要类型时，在 `.env.example` 里写一个示例值
- **同一个变量在不同文件里类型不同**时生成联合类型，比如 `.env` 里是数字、`.env.staging` 里是字符串，得到 `number | string`
- 只包含带前缀（默认 `VITE_`，跟随 Vite 的 `envPrefix`）的变量，代码里拿不到的变量不会出现
- 内容没变时不写文件，不会触发多余的热更新；写入失败（比如没有权限）会直接报错
- 变量全部删掉后，旧的类型文件还在时报错，不自动删除：它声明的变量运行时已经是 `undefined`，类型检查却照样通过（见 [处理报错](/guide/vite/fixing#environment-stale)）。不是本插件生成的同名文件不管
- **`${VAR}` 引用展开后再推断类型**，和 Vite 的 `loadEnv` 一样：每个模式先合并 `.env` 和 `.env.<mode>`（后者覆盖前者），再展开。`.env` 里写 `PORT=3000` 和 `VITE_PORT=${PORT}`，`VITE_PORT` 的类型是 `number`。不同之处是只用要提交的文件、不读 shell 里的环境变量：引用了只在 shell 或 `*.local` 里的变量时，按展开成空字符串推断（类型是 `string`），这样生成的文件在每台机器上都一样

**这个文件要提交。** 类型检查和 AI agent 都靠它知道项目有哪些环境变量、是什么类型。CI 里 build 时会重新生成，`.env` 没改就和提交的内容一样。文件带 `// prettier-ignore`，不论项目的 Prettier 怎么配置都不会改写它，也能直接通过 lint 和依赖检查。变量名和 JSON 值里的键名照 `.env` 里的原样写成属性名（如 `VITE_apiUrl`、`base_url`），注释也照抄，不用为了 lint 改写法：文件第二行的 `/* eslint … */` 关掉了查属性名格式（`@typescript-eslint/naming-convention`）和注释里多余星号（`jsdoc/no-multi-asterisks`）的两条规则，只对这个文件生效，文件换名字、换位置都管用。

### 怎么调整

| 想要                     | 写法                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| 类型文件放到别处         | `conventions({ env: { dts: 'types/environment.d.ts' } })`，路径相对项目根目录，要在 tsconfig 的 `include` 里 |
| 不生成类型文件，只解析值 | `conventions({ env: { dts: false } })`                                                                       |
| 某个变量用自己的值       | 在 `define` 里写 `'import.meta.env.VITE_X': JSON.stringify(...)`，你写的优先                                 |
| 完全用 Vite 的默认行为   | `conventions({ env: false })`：值全是字符串，也不生成类型                                                    |

`env` 只有 `dts` 一个子选项，写错名字或写成别的类型（如 `dts: true`）会直接报错。

## `metadata`：构建元数据 {#metadata}

**为什么**：排查线上问题时，第一件事是确认「现在跑的是哪个版本、哪次提交」。把这些信息在构建时写进代码，就能在控制台、错误上报、关于页面里直接拿到。

**做了什么**：注入一个全局常量 `__APP_METADATA__`：

| 字段        | 内容                                                                     |
| ----------- | ------------------------------------------------------------------------ |
| `version`   | 离项目根目录最近的 `package.json` 里的 `version`                         |
| `buildTime` | 构建（或启动 dev server）的时间，ISO 8601 格式                           |
| `commit`    | git commit 的短哈希。不在 git 仓库里构建时（如从压缩包构建）没有这个字段 |

用法：

```ts
console.info(`version ${__APP_METADATA__.version}`, __APP_METADATA__)

reportError(error, { release: __APP_METADATA__.commit ?? __APP_METADATA__.version })
```

它是构建时替换的常量，产物里直接是对象字面量，没有运行时开销。类型需要在 tsconfig 的 `types` 里加 `@ruleo/vite-config/client`（见 [接入项目](/guide/vite/setup#types)）。

**要注意**：`buildTime` 每次构建都不一样，引用它的文件的产物 hash 每次都会变，浏览器和 CDN 缓存随之失效。只在入口或少数几个文件里引用它，影响就很小。

**怎么调整**：不需要时写 `metadata: false`；想放自己的内容时，在 `define` 里写 `__APP_METADATA__`，你写的优先（这时类型也要自己声明）。

## `i18nImages`：多语言图片 {#i18n-images}

**为什么**：带文字的横幅、活动图每种语言要换一张。Tailwind 里拼接的类名（`bg-[url(/img/${lang}/x.png)]`）不生成 CSS，`url()` 里也不能写 `var()`，所以「图片名 → 每种语言的文件」必须事先写成 CSS。这个对应关系从图片目录生成，业务代码只写固定的名字。为什么这样设计见 [架构决策](/design/decisions/i18n-images)。

**做了什么**：图片按语言放目录，语言目录名用 `<html lang>` 的写法：

```
src/assets/i18n/
├── zh/
│   ├── banner.svg
│   └── badge.svg      # en 没有这张，英文页面显示中文的
└── en/
    └── banner.svg
```

`pnpm dev`、`pnpm build` 启动时扫描一次，生成两个文件（下面是 `playground/vue` 实际生成的）。`src/i18n-images.css`：

```css
/* 由 @ruleo/vite-config 根据 src/assets/i18n 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新 */
/* 背景图写 bg-i18n-<名字>，按 <html lang> 切换；某个语言没有的图显示默认语言 zh 的 */

:root {
  --i18n-badge: url(./assets/i18n/zh/badge.svg);
  --i18n-banner: url(./assets/i18n/zh/banner.svg);
}

:root:lang(en) {
  --i18n-banner: url(./assets/i18n/en/banner.svg);
}

@utility bg-i18n-badge {
  background-image: var(--i18n-badge);
}

@utility bg-i18n-banner {
  background-image: var(--i18n-banner);
}
```

`src/i18n-images.ts` 导出 `i18nImage(名字, 语言)` 和名字的类型 `I18nImageName`（这里是 `'badge' | 'banner'`）。地址用 Vite 的 `import.meta.glob(…, { query: '?url' })` 取，dev、build、SSR、Vitest 里都能直接放进 `src`。

用法（React 和 Vue 一样，只是写在 `className` 还是 `class`）：

```css
/* src/style.css：Tailwind 的 CSS 入口 */
@import 'tailwindcss';
@import './i18n-images.css';
```

```vue
<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { i18nImage } from '@/i18n-images'

const { locale } = useI18n()
</script>

<template>
  <!-- 背景图：按 <html lang> 自动切换 -->
  <div class="bg-i18n-banner h-20 bg-contain bg-no-repeat" />
  <!-- <img>：传入当前语言 -->
  <img alt="" :src="i18nImage('banner', locale)" />
</template>
```

```tsx
import { useTranslation } from 'react-i18next'

import { i18nImage } from '@/i18n-images'

export function Banner() {
  const { i18n } = useTranslation()
  return <img alt="" src={i18nImage('banner', i18n.language)} />
}
```

- **当前语言以 `<html lang>` 为准**：切换语言时同步改它（`document.documentElement.lang = locale`），背景图就跟着换。`lang` 写在 `<html>` 上本来也是无障碍和 SEO 的要求
- **语言的匹配和 `:lang()` 相同**（`i18nImage` 还认 `zh_CN` 这种下划线写法）：`<html lang="en-US">` 用 `en` 的图，`zh-TW` 有自己的目录时用它、没有时用 `zh` 的；`i18nImage` 的匹配规则一样，语言不区分大小写
- **缺图时回退到默认语言**，并在 dev / build 时打一条警告：第一行汇总哪个语言缺几张，下面按目录树列出缺的图。路径取默认语言里的那张，补图时照着放（格式可以不同）。同一层目录在前、文件在后，只有一个子目录的目录合并成一行。在终端里连线变暗、语言名加粗、缺的文件名标黄，什么时候有颜色和 Vite 自己的日志一致（同样用 picocolors：认 `NO_COLOR`、`FORCE_COLOR`、`CI`，按 stdout 是不是终端判断）。默认语言缺图直接报错（没有可以回退的图）

  ```
  [ruleo:i18n-images] en 缺 6 张，ja 缺 1 张，ko 缺 1 张，zh-TW 缺 9 张，这些语言下显示默认语言 zh 的图：
  src/assets/i18n
  ├─ en
  │  ├─ checkout/pay
  │  │  ├─ fail.svg
  │  │  └─ success.svg
  │  ├─ home
  │  │  ├─ feature-1.svg
  │  │  └─ feature-2.svg
  │  ├─ badge.svg
  │  └─ empty-state.svg
  │
  ├─ ja
  │  └─ checkout/pay/fail.svg
  │
  ├─ ko
  │  └─ badge.svg
  │
  └─ zh-TW
     ├─ checkout
     │  ├─ pay
     │  │  ├─ fail.svg
     │  │  └─ success.svg
     │  └─ coupon.svg
     ├─ home
     │  ├─ feature-1.svg
     │  ├─ feature-2.svg
     │  └─ hero.svg
     ├─ badge.svg
     ├─ empty-state.svg
     └─ logo.svg
  ```

- **子目录连进名字**：`zh/home/hero.png` → `bg-i18n-home-hero`、`i18nImage('home-hero', …)`。文件名和子目录名只能用小写字母、数字和 `-`
- **hash**：生成文件里写的是相对路径，图片经过 Vite 处理，构建后是带 hash 的地址；每种语言的图都会进产物，浏览器只下载当前语言的背景图
- **写错会报错**：`bg-i18n-baner` 由 ESLint 报出（项目开了 `@ruleo/eslint-config` 的 `tailwind`，见 [Tailwind 指南](/guide/tailwind#i18n-images)），`i18nImage('baner', …)` 是类型错误
- 语言目录、子目录可以是符号链接（如 monorepo 里共用的图片）
- 图片目录不存在时什么都不做；默认语言没写时是 `zh`，图片目录里没有 `zh/` 时报错，提示新建或改 `defaultLang`
- 不再使用多语言图片（删掉图片目录；写过 `defaultLang` 的也去掉）时，旧的生成文件还在会报错，提示删掉它们和 CSS 入口里的 `@import`（不自动删，`@import` 要一起去掉）

**两个生成文件都要提交**：lint、类型检查和 agent 都靠它们知道有哪些图。dev 启动和 build 时各生成一次；`pnpm dev` 运行中会监听图片目录，增删图片、改名、增删语言目录后自动重新生成，页面随之热更新。内容没变时不写文件。

dev 运行中出错（如新加的图片名字不合规）不会让 dev 退出：终端打印报错，浏览器显示错误浮层，改好后自动恢复。

### 怎么调整 {#i18n-images-options}

| 选项          | 默认                    | 作用                                              |
| ------------- | ----------------------- | ------------------------------------------------- |
| `defaultLang` | `'zh'`                  | 默认语言（一个语言目录名）                        |
| `dir`         | `'src/assets/i18n'`     | 图片目录，相对项目根目录                          |
| `css`         | `'src/i18n-images.css'` | 生成的 CSS，要在 Tailwind 的 CSS 入口里 `@import` |
| `ts`          | `'src/i18n-images.ts'`  | 生成的 TS 模块                                    |

```ts
conventions({ i18nImages: { defaultLang: 'en' } }) // 主语言是英文的项目
```

选项名写错（如 `defaultLocale`）会报错。生成文件到图片的相对路径里不能有空白、引号、括号、`#`、`?`、`%`、反斜杠（写进 CSS 的 `url()` 和 `import.meta.glob` 不安全），也不能跨盘符（Windows），遇到时报错。不需要时写 `i18nImages: false`。

## `chunkReload`：旧 chunk 加载失败时刷新 {#chunk-reload}

问题和做法都来自 Vite 官方文档的 [Load Error Handling](https://cn.vite.dev/guide/build#load-error-handling)。

**为什么**：构建产物按路由拆成多个 chunk，文件名带 hash。发了新版、旧文件被删掉之后，还开着旧页面的用户切换路由时，页面去请求旧版本的 chunk，得到 404，动态 import 失败，页面白屏。刷新一次拿到新的 `index.html` 就好了，但用户不知道要刷新。

**做了什么**：`pnpm build` 时往 `index.html` 的 `<head>` 里注入一段内联脚本，位置在你写的 `<head>` 内容（包括 `<meta charset>` 和 CSP 的 `<meta http-equiv>`）之后、Vite 注入的样式表和入口脚本之前。`vite:preloadError` 只由打包后的模块代码派发，而模块脚本都是延迟执行的，所以这段脚本总是先注册好监听。动态 import（或它预加载的依赖）失败时 Vite 在 `window` 上派发 `vite:preloadError` 事件，脚本监听它：

| 情况                                                                          | 脚本做什么                                                                                                                 |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 普通页面第一次失败                                                            | 在 sessionStorage 留下标记，`event.preventDefault()`（不再抛出这个错误），刷新页面                                         |
| 已经在刷新，同一页面又失败（一个 chunk 的 JS 和 CSS 都 404 时会连续失败几次） | 同样 `preventDefault()`，不重复刷新                                                                                        |
| 页面是自动刷新打开的，还没加载完、或加载完不到 10 秒又失败                    | 什么都不做，错误照常抛出：刷新后马上又失败，多半不是版本偏差（或 `index.html` 被缓存了），交给页面自己的错误处理和错误上报 |
| 页面是自动刷新打开的，加载完超过 10 秒后又失败（期间又发了一版）              | 再刷新一次                                                                                                                 |
| sessionStorage 不可用（隐私模式、被禁用、读写时抛错）                         | 什么都不做，错误照常抛出：留不下标记就无法防止无限刷新，宁可报错                                                           |

10 秒从刷新打开的页面**加载完**（`load` 事件）开始算，不从刷新那一刻算：网络再慢，刷新出来的页面在加载过程中又失败也不会再刷新，不会循环。标记只作用于紧接着的那一次页面加载，新页面一开始就把它删掉，之后用户自己刷新的页面照常处理。

构建产物里是这样的（实际运行得到，`build.minify` 默认开启时）：

<!-- prettier-ignore -->
```html
<!doctype html>
<html lang="zh">
  <head>
    <meta charset="UTF-8" />
    <title>app</title>
    <script>(function(){var k="repo-vite-config:chunk-reload",r=0,l=0,p=0;try{p=sessionStorage.getItem(k)==="1";if(p)sessionStorage.removeItem(k)}catch(x){}window.addEventListener('load',function(){l=Date.now()});window.addEventListener('vite:preloadError',function(e){if(r){e.preventDefault();return}if(p&&(!l||Date.now()-l<10000))return;try{sessionStorage.setItem(k,"1")}catch(x){return}r=1;e.preventDefault();location.reload()})})()</script>
    <script type="module" crossorigin src="/assets/index-Beivqo3Z.js"></script>
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>
```

脚本约 420 字节，写成 ES5 语法；sessionStorage 的 key 是 `repo-vite-config:chunk-reload`。`pnpm dev` 时不注入：dev 里文件随取随有，不存在旧 chunk。

**前提和局限**：

- **`index.html` 必须配 `Cache-Control: no-cache`**：刷新后浏览器要重新向服务器确认 `index.html`，才拿得到新版引用的 chunk。否则刷新后还是缓存里的旧页面，旧 chunk 照样 404。这是部署（Nginx、CDN）的配置，本包管不到。带 hash 的 `assets/` 下的文件反过来可以长期缓存
- **开启 `legacy` 时，IE 11 这类浏览器不会自动刷新**：plugin-legacy 给旧浏览器产出的 SystemJS 版本也经过 Vite 的预加载包装，失败时同样派发 `vite:preloadError`，脚本照常生效；但派发事件用的是 `new Event()`，不支持它的浏览器（IE 11）在派发时就出错，错误照常抛出，不会刷新
- **严格的 CSP 要放行这段内联脚本**：CSP 不允许内联脚本时（`script-src` 里没有 `'unsafe-inline'`、hash 或 nonce），浏览器会拦下它，等于没开。CSP 写在 `<meta http-equiv>` 里也一样，脚本在它后面、受它约束。放行的办法：
  - 用 nonce 的项目：配 Vite 原生的 [`html.cspNonce`](https://cn.vite.dev/config/shared-options#html-cspnonce)，Vite 给 HTML 里的脚本加 nonce 时这段也会带上，不用另外处理
  - 用 hash 的项目：把这段脚本的 sha256 加进 `script-src`。脚本内容随本包版本变化，升级后要重新计算
  - 都不想要：写 `chunkReload: false` 关掉，在自己的入口代码里处理 `vite:preloadError`
- **自动刷新那一次，错误上报仍会收到一个错误**：`preventDefault()` 后 Vite 不再抛出原来的加载错误，但这次动态 import 会以 `undefined` 完成，等着它的代码在页面刷新前就会报另一个错误，比如 React.lazy 的 `lazy: Expected the result of a dynamic import() call`、路由解析组件失败、解构 `undefined`。这是 Vite 的行为，脚本改变不了。错误上报想区分这类错误时，可以在 `vite:preloadError` 之后的短时间内忽略它们

**怎么调整**：只接受 `true` / `false`。要自己处理（比如先弹提示再刷新）时写 `chunkReload: false`，在入口里照官方文档监听 `vite:preloadError`。

## `testing`：Vitest 的默认值 {#testing}

**为什么**：测试配置和别的工具连在一起：`globals` 要和 tsconfig 里的 `vitest/globals` 一致，测试文件放在哪要和依赖检查、Knip 认的一致。这些默认值放在一处，测试配置也就写在 `vite.config.ts` 里，路径别名、环境变量这些约定在测试里同样生效。

**做了什么**：给 `test` 字段补上四个默认值：

| 字段          | 默认值                       | 为什么                                                                                        |
| ------------- | ---------------------------- | --------------------------------------------------------------------------------------------- |
| `environment` | `'jsdom'`                    | 组件测试需要 DOM；jsdom 和浏览器的行为最接近，社区资料也最多                                  |
| `globals`     | `true`                       | 测试里直接写 `describe`、`it`、`expect`，和 Jest 的写法一致                                   |
| `include`     | `['src/**/*.test.{ts,tsx}']` | 测试放在源文件旁边的 `__tests__/`，见 [测试放在哪](/reference/eslint/ruleset#tests-directory) |
| `setupFiles`  | `['./src/test-setup.ts']`    | 每个测试文件之前运行，通常用来引入 `@testing-library/jest-dom` 的断言                         |

`environment: 'jsdom'` 需要项目自己安装 `jsdom`；`globals: true` 需要在 tsconfig 的 `types` 里加 `vitest/globals`，否则编辑器不认识 `it`、`expect`（见 [接入项目](/guide/vite/setup#types)）。

Vite 不读 `test` 字段，`pnpm dev`、`pnpm build` 不受影响，没装 Vitest 的项目开着它也不会出错。

::: warning 不要另建 `vitest.config.ts`
Vitest 找到 `vitest.config.ts` 时优先用它，不再读 `vite.config.ts`，`conventions()` 的约定在测试里就全部失效了：别名解析不了、环境变量不按类型解析。测试配置直接写在 `vite.config.ts` 的 `test` 字段里。
:::

### `test` 字段的类型 {#testing-types}

`test` 字段是 Vitest 加进 Vite 配置类型里的，`vite.config.ts` 第一行要写一条三斜线指令，`defineConfig` 照常从 `vite` 引入：

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
```

这是 Vitest 文档里给已有 `vite.config.ts` 的项目的 [写法](https://vitest.dev/config/)。不写时 `test` 字段报类型错误（`'test' does not exist in type 'UserConfigExport'`）。

本包的类型声明里不带这条引用：带上的话，没装 Vitest 的项目类型检查会找不到 `vitest/config`。反过来，项目不再用 Vitest 时要删掉这一行，否则类型检查报 `Cannot find type definition file for 'vitest/config'`。

### 怎么调整 {#testing-options}

直接写原生的 `test` 字段，写了的字段以你的为准，没写的仍用默认值：

```ts
/// <reference types="vitest/config" />
// …其余 import 不变

export default defineConfig({
  plugins: [react(), conventions()],
  test: {
    // 只改这一项，globals、include、setupFiles 仍是默认值
    environment: 'happy-dom',
  },
})
```

常见的几种：

| 想要                   | 写法                                                  |
| ---------------------- | ----------------------------------------------------- |
| 不需要 setup 文件      | `test: { setupFiles: [] }`                            |
| setup 文件放在别处     | `test: { setupFiles: ['./tests/setup.ts'] }`          |
| 测试放在 `tests/` 目录 | `test: { include: ['tests/**/*.test.ts'] }`           |
| 纯逻辑的包，不需要 DOM | `test: { environment: 'node' }`，这时也不用安装 jsdom |
| 一个默认值都不要       | `testing: false`，`test` 字段全部自己写               |

注意 `include`、`setupFiles` 这类数组是**整个替换**，不是追加：写了 `include: ['tests/**/*.test.ts']`，`src/` 下的测试就不再运行。两处都要时写全：`include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts']`。

`testing` 只接受 `true` / `false`，写成对象会报错：改默认值用上面的 `test` 字段。

### setup 文件不存在时 {#testing-setup-file}

用默认的 `setupFiles` 而文件不存在时，跑测试会直接报错（实际运行得到，省略了调用栈）：

```
⎯⎯⎯⎯⎯⎯⎯ Startup Error ⎯⎯⎯⎯⎯⎯⎯⎯
ConventionsError: 找不到测试的 setup 文件 ./src/test-setup.ts：新建这个文件，或在 vite.config.ts 里写 test.setupFiles 指向实际路径（不需要时写 []）
```

按提示新建 `src/test-setup.ts`，或者写 `test: { setupFiles: [] }`。不要留一个空文件，空文件过不了 lint。

这个检查只在 Vitest 里进行。`pnpm dev`、`pnpm build` 不检查，用 `vite build --mode test` 构建测试环境时也不会报这个错。

### 测试里上传文件 {#testing-form-data}

jsdom 的 `FormData` 和 Node 的 `fetch` 不兼容：测试里上传文件会报 `RequestContentLengthMismatchError`、`Premature close`，在 MSW 的 mock 里读 `request.formData()` 也会失败。真实浏览器里没有这个问题。在 setup 文件里引入一行就能照常测：

```ts
// src/test-setup.ts
import '@ruleo/vite-config/jsdom-form-data'
```

之后 `fetch`、ky、`XMLHttpRequest` 都能上传 `FormData`，mock 里读得到文件名和内容。只在 jsdom 环境里起作用。生成的项目已经引入了。

## `legacy`：兼容旧浏览器 {#legacy}

基于 [@vitejs/plugin-legacy](https://github.com/vitejs/vite/tree/main/packages/plugin-legacy)。构建时额外产出一份旧浏览器能运行的代码和 polyfill，不支持 ES 模块的浏览器会自动加载它。

**默认关闭**：要不要兼容旧浏览器取决于项目的用户，而它会让构建明显变慢、产物变多。确实需要时开启：

```ts
conventions({ legacy: { targets: ['chrome >= 64', 'safari >= 12'] } })
```

对象直接传给 plugin-legacy，选项见它的文档。代码里可以用 `import.meta.env.LEGACY` 判断当前是不是旧浏览器版本（dev 时是 `false`）。

开启后不要再在 `plugins` 里手写 `legacy()`，两处都写会报错。

## `compression`：预压缩 {#compression}

基于 [vite-plugin-compression2](https://github.com/nonzzz/vite-plugin-compression)。构建时为产物额外生成 `.gz` 和 `.br` 文件，服务器可以直接返回压缩好的文件，不用每次请求时再压缩。

**默认关闭**：只有服务器配置了读取预压缩文件（如 Nginx 的 `gzip_static`、`brotli_static`）才有用，否则只是多了一堆文件。部署环境支持时开启：

```ts
conventions({ compression: true })
// 或传选项，比如只压缩超过 10 KB 的文件
conventions({ compression: { threshold: 10_240 } })
```

## `analyze`：产物体积分析 {#analyze}

基于 [rollup-plugin-visualizer](https://github.com/btd/rollup-plugin-visualizer)。构建时生成一个网页，用图形展示每个依赖在产物里占了多少体积。报告默认写到 `node_modules/.cache/analyze/stats.html`，包含 gzip 和 brotli 后的大小，不会自动打开浏览器。

**默认关闭**：只在排查「为什么包这么大」时需要。本包不读环境变量，需要临时开启时在配置里显式写出来：

```ts
conventions({
  // ANALYZE=1 pnpm build 时生成报告
  analyze: process.env.ANALYZE === '1',
})
```

```sh
ANALYZE=1 pnpm build
open node_modules/.cache/analyze/stats.html
```

写成对象时和默认值浅合并，比如 `analyze: { template: 'sunburst' }` 只改图表样式，其余默认值保留。

## `fileRoutes`：约定式路由 {#file-routes}

基于 vue-router 5 内置的 [约定式路由](https://router.vuejs.org/file-based-routing/)（`vue-router/vite`，原 unplugin-vue-router）。`src/pages/` 的目录结构就是访问路径，不用手写路由表：

```ts
conventions({ fileRoutes: true })
```

```ts
// src/router/index.ts
import { createRouter, createWebHistory } from 'vue-router'
import { routes, handleHotUpdate } from 'vue-router/auto-routes'

export const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes })

if (import.meta.hot) handleHotUpdate(router)
```

在插件自己的默认值上补了四项，前三项和 [依赖检查的页面约定](/reference/depcheck/vue#vue)、[ESLint 的父路由检查](/reference/eslint/ruleset#vue-pages) 一致：

| 选项            | 默认值                 | 为什么                                                                                          |
| --------------- | ---------------------- | ----------------------------------------------------------------------------------------------- |
| `exclude`       | `['**/components/**']` | 页面拆出来的组件放在页面旁边的 `components/`，不生成路由                                        |
| `dts`           | `'src/route-map.d.ts'` | 路由名和参数的类型。放在 `src/` 里，tsconfig 不用另外 include；要提交，并加进 `.prettierignore` |
| `caseSensitive` | `true`                 | 只影响 vue-router 实验中的新路由解析器；不写时每次构建和测试都警告「下个大版本默认改成 `true`」 |
| `getRouteName`  | 大驼峰                 | 路由名用 vue-router 自带的 `getPascalCaseRouteName`，见下面的 [路由名](#file-routes-names)      |

**默认关闭**：只有 Vue 项目用得上，React 项目也在用 `conventions()`。

- **要求项目装了 vue-router 5**。vue-router 是本包的可选 peer 依赖，pnpm 会把它解析到项目自己装的那一份，生成路由的插件和运行时的路由库一定是同一个版本。没装时报错：`conventions({ fileRoutes }) 需要 vue-router 5：运行 pnpm add vue-router@^5，或去掉 fileRoutes 选项`
- **写在 `vue()` 后面也没关系**：插件自己声明了 `enforce: 'pre'`，总是先于 Vue 插件执行
- **根目录是运行 vite 的目录**（插件自己的默认值，不读 Vite 的 `root`）。在项目目录里运行 `pnpm dev` / `pnpm build` 时不用管；从别的目录运行时传 `fileRoutes: { root: ... }`
- `route-map.d.ts` 只在 dev 和 build 时更新。增删页面后先跑一次 `pnpm build`（或开着 `pnpm dev`）再做类型检查，否则会报找不到新的路由名。跑测试时不改写它，和 `src/pages/` 对不上就 [报错](/guide/vite/fixing#generated-stale)；开了实验中的 `experimental.paramParsers` 时不做这项检查

写成对象时和上面的默认值浅合并，其余选项见 [vue-router 的配置说明](https://router.vuejs.org/file-based-routing/configuration)。写了 `exclude` 会整个替换默认值，要保留 `components/` 的排除就一起写上：

```ts
conventions({ fileRoutes: { exclude: ['**/components/**', '**/_*.vue'] } })
```

开启后不要再在 `plugins` 里手写 `VueRouter()`，两处都写会报错。

### 路由名 {#file-routes-names}

路由名按文件路径取大驼峰（vue-router 自带的 `getPascalCaseRouteName`），跳转时按名字写，名字写错由类型检查报出来：

| 页面文件                                   | 路由名        |
| ------------------------------------------ | ------------- |
| `src/pages/index.vue`                      | `Root`        |
| `src/pages/users/index.vue`                | `Users`       |
| `src/pages/users/[id].vue`                 | `UsersId`     |
| `src/pages/users.vue`（`users/` 的父路由） | `UsersParent` |

```vue
<RouterLink :to="{ name: 'UsersId', params: { id: user.id } }">{{ user.name }}</RouterLink>
```

::: info 为什么不用 vue-router 的默认名字
vue-router 默认按文件路径起名（`'/users/'`、`'/users/[id]'`），一一对应、不会重名，但带斜杠和方括号，`users/index.vue` 的名字还要记得带结尾的 `/`。大驼峰的名字好写好读，代价是不同的文件可能得到同一个名字，所以加了下面的重名检查。
:::

类型检查只管按名字跳转：`router.push('/不存在')`、`<RouterLink to="/不存在">` 这种路径字符串，vue-router 的类型接受任意字符串，写错了也不报；`params` 漏写也不报。

**重名直接报错**。大驼峰会把不同的文件变成同一个名字，比如 `users/[id].vue` 和 `users-id.vue` 都是 `UsersId`，而 vue-router 遇到同名路由时会让后加的悄悄替换先加的。`pnpm build` 和 `pnpm dev` 启动时直接失败：

```
ConventionsError: 约定式路由有重名的路由：在其中一个页面里用 definePage({ name: '...' }) 另起名字，或者改文件名
UsersId：src/pages/users-id.vue、src/pages/users/[id].vue
```

dev 运行中新增页面造成重名时不退出：终端打印同样的报错，浏览器每次加载路由表时也在控制台报一次，改好后自动消失。不用 Vite 的错误浮层，是因为浏览器收到任何热更新都会关掉浮层，加页面时紧跟着就有热更新，浮层留不住。

### 从文件路径名升级 {#file-routes-names-upgrade}

之前的版本用的是 vue-router 默认的文件路径名。升级后路由名全部变了，代码里按旧名字跳转的地方，类型检查会报找不到路由名，运行时 `router.push` 抛出 `No match`。有两种改法。

**改用新名字**（推荐）：先跑一次 `pnpm build`（或开着 `pnpm dev`）重新生成 `src/route-map.d.ts`，再跑 `pnpm typecheck`，按报错把旧名字换掉：

| 旧名字          | 新名字    |
| --------------- | --------- |
| `'/'`           | `Root`    |
| `'/users/'`     | `Users`   |
| `'/users/[id]'` | `UsersId` |

`useRoute('/users/[id]')`、`{ name: '/users/[id]' }` 都会被类型检查报出来；测试里手写的路由表（`createRouter({ routes: [{ name: '/users/[id]', ... }] })`）类型检查查不到，要搜一下旧名字一起改。项目的 `AGENTS.md` 里如果写了路由名的例子，也要跟着改。

**保留原来的名字**：`getRouteName` 写回 vue-router 默认的命名函数。项目自己装了 vue-router，直接从它引入：

```ts
// vite.config.ts
import { getFileBasedRouteName } from 'vue-router/unplugin'

conventions({ fileRoutes: { getRouteName: getFileBasedRouteName } })
```

`getRouteName` 也可以写成自己的函数（传入页面节点、返回名字），不管怎么命名，重名检查都照样生效。
