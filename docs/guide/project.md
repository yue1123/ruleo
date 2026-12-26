# 认识生成的项目

`create-ruleo` 生成的项目里，除了业务代码，就是一组很薄的配置文件。这一页带你逐个看一遍，以 `vue-app` 模板为例。

## 目录结构 {#tree}

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    extensionIcons:
      .ts: file-type-ts
      .vue: file-type-vue
      .json: json
      .html: file-type-html
      .yml: file-settings
      .yaml: file-settings
      .md: markdown
---
treeView-beta
my-app/
├── src/ ## 业务代码，按层组织
│   ├── router/ ## 创建路由，路由表按 pages/ 自动生成
│   ├── pages/ ## 页面，目录结构就是访问路径；现在只有起始页
│   ├── composables/
│   │   └── useGreeting.ts ## 起始页的请求示例：用 TanStack Query 封装
│   ├── api/
│   │   ├── http.ts ## 本项目的请求实例：地址前缀
│   │   └── greeting.ts ## 请求函数
│   ├── types/
│   │   └── greeting.ts ## 接口数据的类型
│   ├── mocks/ ## 接口 mock（MSW），开发和测试时用
│   ├── locales/ ## 界面文案：lang/ 下每种语言一个 JSON，index.ts 是 vue-i18n 的实例
│   ├── App.vue ## 根组件
│   ├── main.ts ## 入口：安装插件、查询的重试，开发环境启动 mock
│   ├── style.css ## Tailwind 的入口，颜色也写在这里
│   ├── environment.d.ts ## 环境变量的类型，按 .env 生成
│   ├── route-map.d.ts ## 路由名和参数的类型，按 pages/ 生成
│   └── test-setup.ts ## 测试的 setup 文件：DOM 断言、能上传文件、加载文案、启动 mock
├── packages/
│   └── http/ ## 请求层（@local/http）：基于 ky，只放机制，有自己的测试
├── e2e/
│   └── smoke.test.ts ## 用真实浏览器打开每个页面，确认有内容
├── playwright.config.ts ## 上面这类测试的配置
├── tsconfig.json ## TypeScript 的入口：指向下面两份
├── tsconfig.app.json ## TypeScript：src/ 下的代码
├── tsconfig.node.json ## TypeScript：配置文件
├── ruleo.config.ts ## ruleo 的配置：项目来自哪个模板
├── eslint.config.ts ## ESLint
├── .oxlintrc.json ## oxlint
├── stylelint.config.ts ## Stylelint
├── .dependency-cruiser.ts ## 依赖检查
├── knip.config.ts ## 没人用的文件、导出和依赖
├── turbo.json ## Turborepo：每个脚本怎么缓存、先后顺序
├── x18n.config.json ## 界面文案的检查（x18n）
├── vite.config.ts ## Vite 和测试
├── lefthook.yml ## Git hooks
├── pnpm-workspace.yaml ## pnpm workspace（packages/*）、Node 版本检查、依赖的供应链防护
├── .nvmrc ## Node 版本，fnm / nvm 按它切换
├── .prettierrc ## Prettier（另有 .prettierignore）
├── .vscode/ ## 推荐的扩展、保存时自动修复
├── .env ## 环境变量（另有 .env.development）
├── .gitignore
├── docs/ ## 各类代码怎么写，一个主题一篇，AGENTS.md 里有索引
├── AGENTS.md ## 给 AI agent 的说明（CLAUDE.md 引用它）
├── index.html
└── package.json ## 依赖和脚本
```

## 工具配置 {#configs}

下面是每个配置文件的完整内容。规则都在共享包里，这里只写这个项目自己的信息。

### TypeScript {#typescript}

::: code-group

```json [tsconfig.json]
{
  // 只做入口：编辑器按它找到每个文件归哪份配置管。src/ 归 tsconfig.app.json，根目录的配置文件和 e2e/ 归 tsconfig.node.json
  "files": [],
  "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }]
}
```

```json [tsconfig.app.json]
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    // 写 types 会整个替换 vue-app.json 里的列表，前两项要保留；第三项是 __APP_METADATA__ 的类型
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  },
  // 必须显式写 .vue：只写 "src" 时 .vue 不在 include 里，Vite 的 tsconfigPaths 不处理 .vue 里的导入，@/ 别名会解析失败
  "include": ["src", "src/**/*.vue"]
}
```

```json [tsconfig.node.json]
{
  "extends": "@ruleo/ts-config/node.json",
  "include": [
    "vite.config.ts",
    "eslint.config.ts",
    "stylelint.config.ts",
    ".dependency-cruiser.ts",
    "knip.config.ts",
    "playwright.config.ts",
    "e2e",
    "ruleo.config.ts"
  ]
}
```

:::

严格模式等选项都在 `extends` 的预设里。`tsconfig.app.json` 管浏览器里跑的代码，`tsconfig.node.json` 管 Node 里跑的配置文件；`tsconfig.json` 只做入口，编辑器靠它找到每个文件归哪一份管。`@/` 别名只在 `tsconfig.app.json` 写一次。详见 [TypeScript 配置](./typescript)。

### ESLint {#eslint}

::: code-group

```ts [eslint.config.ts]
import { defineConfig } from '@ruleo/eslint-config'

// tailwind：按 src/style.css 检查类名；tanstackQuery：检查 queryKey 漏写依赖等 TanStack Query 的用法
export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  vue: true,
  tailwind: { entryPoint: 'src/style.css' },
  tanstackQuery: true,
})
```

```json [.oxlintrc.json]
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  // 规则来自 @ruleo/eslint-config；这里只写规则以外的设置（oxlint 的 extends 不继承 env 和 ignorePatterns）
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": {
    "builtin": true,
    "es2026": true,
    "browser": true
  },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage", "**/.turbo"]
}
```

:::

检查 `.ts`、`.vue` 文件里的代码。lint 由两个工具接力：oxlint 很快，先跑最常见的一批规则，ESLint 再跑其余的。`tailwind` 检查写错的类名，`tanstackQuery: true` 打开 TanStack Query 的用法检查。详见 [ESLint](./eslint/)。

### Stylelint {#stylelint}

::: code-group

```ts [stylelint.config.ts]
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

:::

检查 `.css`、`.scss` 和 `.vue` 里的 `<style>`。详见 [Stylelint](./stylelint/)。

### 依赖检查 {#depcheck}

::: code-group

```ts [.dependency-cruiser.ts]
// Vue 预设：分层依赖方向（router → pages → components → composables → stores → api → types / utils）、
// 禁止循环依赖、依赖卫生和 Vue 特有的约束。违规时 `pnpm depcheck` 的报错写明了应该怎么改

import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({
  framework: 'vue',
  // 路径别名 @/ 写在这份里，tsconfig.json 只是入口
  tsConfig: 'tsconfig.app.json',
  // 请求层是本地包 packages/http：请求库（ky 等）只能在包里用，应用里只有 api 层能引用这个包
  httpPackage: 'packages/http',
})
```

:::

检查文件之间谁引用了谁，见下面的 [业务代码放在哪](#src)；`tsConfig` 指到写着 `@/` 别名的那一份；`httpPackage` 见下面的 [请求层](#http)。详见 [依赖检查](./depcheck/)。

### 未使用代码 {#knip}

::: code-group

```ts [knip.config.ts]
// Knip：找出没人用的文件、导出和依赖（pnpm knip）。
// Vite、Vitest、Vue、ESLint、dependency-cruiser 等由 Knip 的插件按依赖自动识别，约定式路由的页面、src/mocks/ 也能从入口找到，
// 这里只写它识别不到的。每条忽略都要写原因：不要为了让检查通过而忽略，先确认是不是真的没人用，没人用就删掉。

import type { KnipConfig } from 'knip'

const config: KnipConfig = {
  workspaces: {
    // 根目录的应用；packages/ 下的本地包按默认规则检查（package.json 的入口、测试文件），不用另外配置
    '.': {
      entry: [
        // @ruleo/vite-config 的 conventions()（testing 选项）默认把它加进 Vitest 的 setupFiles，Knip 读不到插件运行时补的配置
        'src/test-setup.ts',
        // ruleo 的配置文件，由 ruleo 自己加载
        'ruleo.config.ts',
      ],
      // @ruleo/stylelint-config 把预设和插件解析成它自己 node_modules 里的路径，Knip 执行配置后会当成本项目引用了这些包；
      // 只把 stylelint.config.ts 当普通入口，分析它的 import
      stylelint: {
        config: [],
        entry: ['stylelint.config.ts'],
      },
      ignoreDependencies: [
        // lefthook.yml 用 extends 引用 node_modules/@ruleo/lefthook-config/ 下的文件，Knip 不跟踪 extends
        '@ruleo/lefthook-config',
        // 共享 hooks 里的密钥检查（@ruleo/lefthook-config 的 src/scripts/secrets.sh）调用它
        'secretlint',
        // 模板预装的库，写业务代码时直接用，不要另装同类的库（见 AGENTS.md）。用上之后也留着：knip 脚本带了 --no-config-hints，不提示删掉多余的忽略
        '@ruleo/frame',
        'es-toolkit',
      ],
    },
  },
}

export default config
```

:::

找出没人引用的文件、没人用的导出和 `package.json` 里没人用的依赖，由 `pnpm knip` 运行。用到的工具（Vite、Vitest、Vue 等）由 Knip 自己识别，配置里只写它识别不到的。报出来的东西删掉；只在同一个文件里用到的导出，去掉 `export`。为什么用它、和依赖检查怎么分工，见 [架构决策：Knip](/design/decisions/knip)。

### Turborepo {#turbo}

::: code-group

```json [turbo.json]
{
  "$schema": "https://v2-11-11.turborepo.dev/schema.json",
  // 应用在仓库根目录，它的脚本写成 //#脚本名；packages/ 下的包直接写脚本名。pnpm verify 两边都跑，没变的命中缓存。
  // 应用依赖的 packages/ 里的源码由 turbo 自动算进缓存，改了会重新跑。新增脚本后跑 pnpm ruleo turbo-discover，按它说的加
  // .env.local 不提交，turbo 默认看不到它：全部列上，改了环境变量就重新跑
  "globalDependencies": [".env*"],
  "tasks": {
    "//#dev": { "cache": false, "persistent": true },
    // 产物里有 git commit 和构建时间，还会更新 src/ 里生成的类型：用缓存会拿到旧的，每次都真的构建
    "//#build": { "cache": false },
    // 不对应任何脚本：让 packages/ 下的包互相引用时，被引用的包变了，引用它的也重新跑
    "transit": { "dependsOn": ["^transit"] },
    // outputLogs：默认只打印失败的；通过时也可能有警告的几项（没人引用的文件、漏翻译等）全部打印
    "typecheck": { "dependsOn": ["transit"], "outputs": [], "outputLogs": "errors-only" },
    "//#typecheck": { "outputs": [], "outputLogs": "errors-only" },
    // 根目录的 lint 连 packages/ 一起查
    "//#lint": {
      "inputs": ["$TURBO_DEFAULT$", "packages/*/*.ts", "packages/*/src/**", "packages/*/test/**"],
      "outputs": [],
      "outputLogs": "errors-only"
    },
    "//#lint:style": { "outputs": [], "outputLogs": "full" },
    "//#depcheck": { "outputs": [], "outputLogs": "full" },
    "//#i18n": { "outputs": [], "outputLogs": "full" },
    "test": { "dependsOn": ["transit"], "outputs": [], "outputLogs": "errors-only" },
    "//#test": { "outputs": [], "outputLogs": "errors-only" },
    // 它会先构建，构建时可能更新 src/route-map.d.ts：等读这个文件的检查跑完再开始
    "//#test:e2e": {
      "dependsOn": ["typecheck", "test"],
      "outputs": [],
      "outputLogs": "errors-only"
    },
    // 要看整个仓库的引用关系，每次都跑
    "//#knip": { "cache": false, "outputLogs": "errors-only" },
    "//#turbo:check": { "cache": false, "outputLogs": "errors-only" }
  }
}
```

:::

`pnpm verify` 用 [Turborepo](https://turborepo.dev/) 同时跑各项检查，没变的直接用上次的结果：全部重跑约 6 秒，什么都没改时不到 1 秒。结果存在本机的 `.turbo/`，不提交。

- 应用在仓库根目录，turbo 把它的脚本写成 `//#脚本名`；`packages/` 下的包直接写脚本名。加一个本地包，它的 `typecheck`、`test` 会自动跟着跑
- 单独跑的 `pnpm lint`、`pnpm test` 不经过 turbo，每次都真的跑。怀疑缓存不对时，用 `pnpm verify --force` 全部重跑
- 新增或改了脚本后跑 `pnpm ruleo turbo-discover`，它说明要不要加、怎么写。`turbo.json` 写错了多半不报错，所以 `verify` 里有一项 `turbo:check` 专门查它，见 [turbo-discover](./turbo)

### 界面文案 {#i18n}

::: code-group

```json [x18n.config.json]
{
  "$schema": "https://x18n.dev/schema/config.json",
  "sourceLocale": "zh",
  "presets": ["vue-i18n"],
  "resources": [{ "pattern": "src/locales/lang/{locale}.json" }]
}
```

:::

界面上的文字用 [vue-i18n](https://vue-i18n.intlify.dev/) 写成 key，文案放在 `src/locales/lang/<语言>.json`，以中文为准。每种语言单独打包，用到时才下载：切换语言用 `src/locales/index.ts` 的 `setLocale()`，没翻译的 key 显示中文，所以中文总会加载。[x18n](https://x18n.dev/) 读这些文件和代码里的 `t('…')` 和 `I18nT` 组件，`pnpm i18n`（`x18n check`）报出代码用了却不存在的 key、没人用的 key、和中文对不上的占位符。配置只写了三件事：中文是源语言、只开 vue-i18n 的预设、语言文件在哪。

增删改文案不手改 JSON，用 `pnpm exec x18n apply`、`rename`、`delete` 这些命令，它们保持文件的格式和顺序；全局装了 ruleo 时 `ruleo i18n <命令>` 一样，见 [命令参考：i18n](/cli/reference#i18n)。给 agent 的用法用 `pnpm ruleo guide i18n` 看。

### Tailwind {#tailwind}

::: code-group

```css [src/style.css]
@import 'tailwindcss';
@import '@ruleo/tailwind-utilities';

/* 整个应用默认是深色；颜色写成变量，用 bg-background、text-muted 这样的类名 */
@theme {
  --color-background: #16171d;
  --color-surface: #1d1e25;
  --color-border: #2e303a;
  --color-foreground: #f3f4f6;
  --color-muted: #9ca3af;
  --color-accent: #42b883;
}

@layer base {
  html {
    @apply bg-background text-foreground scheme-dark;
  }
}
```

:::

样式写 [Tailwind CSS v4](https://tailwindcss.com/) 的类名。深色背景、文字颜色和几种常用色都是 `@theme` 里的变量，写成 `bg-surface`、`text-muted` 这样的类名。`@ruleo/tailwind-utilities` 加上扩大点击范围的 `hit-*`，见 [Tailwind 工具类](./tailwind)。

### ruleo {#ruleo}

::: code-group

```ts [ruleo.config.ts]
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  // 项目来自哪个模板：ruleo generate 从这里拉生成器，ruleo upgrade-template 升级后更新它
  template: {
    name: 'vue-app',
    source: 'git@git.example.com:web/templates.git',
    ref: 'main',
    commit: '4fd5cfa…',
  },
})
```

:::

`template` 由创建项目时写上，见 [项目记下了自己从哪来](./create/#provenance)。团队的插件、脚本说明、生成器的名字规则也写在这个文件里，见 [ruleo 的配置](/cli/plugin-api#config)。

### Vite {#vite}

::: code-group

```ts [vite.config.ts]
/// <reference types="vitest/config" />
// 约定（路径别名读 tsconfig、环境变量类型、构建元数据、约定式路由、测试默认值）来自 @ruleo/vite-config，
// 这里只写本应用自己的配置；第一行给 test 字段带上类型（Vitest 官方写法）

import { msw } from 'msw/vite'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  // vue-i18n 的编译开关：只用 Composition API，组件（I18nT）用到时显式引入、不全局注册，生产构建不带 devtools 支持。
  // 不写时构建照样能用，但这些都会打进包里、开发时控制台有警告。值要写成布尔字面量
  define: {
    __VUE_I18N_FULL_INSTALL__: false,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
  plugins: [
    vue(),
    tailwindcss(),
    // fileRoutes：约定式路由，src/pages/ 下的 .vue 都是页面，路径按目录结构生成；
    // 页面旁边的 components/ 不生成路由；路由类型写到 src/route-map.d.ts（要提交）
    conventions({ fileRoutes: true }),
    // dev 时提供 MSW 的 worker 脚本（src/mocks/）。worker-only：只提供脚本，由 main.ts 用 setupWorker 启动；
    // 这个模式在 build 时也会把脚本写进 dist/，生产环境用不到，所以只在 dev（serve）时启用
    { ...msw({ mode: 'worker-only' }), apply: 'serve' },
  ],
})
```

:::

仍然是 Vite 原生的写法，只是 `plugins` 里多了几项：`tailwindcss()` 生成样式，`conventions()` 补上构建约定和 Vitest 的默认配置（`fileRoutes` 按 `src/pages/` 的目录结构生成路由，见下面的 [页面和路由](#pages)），`msw` 在开发时提供接口 mock 用的 worker 脚本（见下面的 [接口数据和 mock](#data)）。`define` 里是 vue-i18n 的编译开关（见下面的 [界面文案](#i18n)）。第一行的三斜线指令让 `test` 字段有类型。测试配置也写在这个文件里，没有单独的 `vitest.config.ts`。详见 [Vite](./vite/)。

### Git hooks {#git-hooks}

::: code-group

```yaml [lefthook.yml]
# 通用规则来自 @ruleo/lefthook-config，这里只放本项目特有的配置
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

:::

`git commit` 时检查并修复暂存的文件、检查提交信息。详见 [Git hooks](./git-hooks/)。

### pnpm 设置 {#pnpm}

::: code-group

```yaml [pnpm-workspace.yaml]
# 根目录是应用本身；packages/ 下是项目自己的本地包（如请求层 packages/http），应用用 workspace:* 引用它们
packages:
  - 'packages/*'

# 依赖的供应链防护：改这里会被 Git hooks 的 risky-paths 标记，agent 提交时需要人确认

# Node 版本不满足 package.json 或任一依赖的 engines.node 时，安装直接失败（默认只是警告，装完运行时才出各种奇怪的错）
engineStrict: true
# 只安装发布满 1 天（单位：分钟）的版本：被投毒的版本通常在几小时内被发现并撤下
minimumReleaseAge: 1440
minimumReleaseAgeExclude:
  - '@ruleo/*'
# 依赖带安装脚本、又没有写进下面两个列表时，安装直接失败。新依赖需要运行脚本时，用 pnpm approve-builds 选择
strictDepBuilds: true
# 不运行安装脚本的包：lefthook 的脚本是 lefthook install，和 package.json 的 prepare 重复；core-js 的脚本只打印赞助信息；
# vue-demi（@tanstack/vue-query 的依赖）的脚本按装的 Vue 版本切换 lib/，包里默认就是 Vue 3 版本，不运行结果一样
ignoredBuiltDependencies:
  - core-js
  - lefthook
  - vue-demi
```

:::

根目录是应用，`packages/` 下是它用的本地包（现在只有请求层），应用在 `package.json` 里用 `"@local/http": "workspace:*"` 引用。Node 版本不对时 `pnpm install` 直接失败，见 [快速开始：准备](./getting-started#requirements)。刚发布不到一天的版本装不上；新加的依赖带安装脚本时 `pnpm install` 会失败，看过脚本后用 `pnpm approve-builds` 允许，或者加进 `ignoredBuiltDependencies`（手动加的要删掉 `node_modules` 再装，不然 pnpm 按上次的结果继续报错）。

::: info 为什么要等一天
被投毒的版本通常几个小时内就会被发现、撤下，中招的是这段时间里安装的人。agent 加依赖很随意，包名还可能是编出来的，而抢注这类名字的包几乎都是新发布的。详见 [架构决策：依赖的供应链防护](/design/decisions/supply-chain)。
:::

### Prettier 和编辑器 {#editor}

格式化交给 Prettier（`.prettierrc`），lint 里不含格式类规则。`.vscode/` 里是推荐的扩展和保存时自动修复的设置，见 [编辑器设置](./editor)。

## 给 AI agent 的说明 {#agents}

`AGENTS.md` 写给在项目里干活的 AI agent，每次对话都整份加载，所以只有三十来行：常用命令、必须遵守的几条规则，和一张「要做什么 → 先看哪里」的索引。请求、文案、测试这些具体怎么写，按主题放在 `docs/` 里，一共 7 篇，agent 做到哪类事才读哪篇。

这些说明归项目所有，写法变了直接改。模板更新了说明时，`pnpm ruleo upgrade-template` 会一起合并进来，见 [跟上新的模板](./create/#upgrade)。

Codex、Cursor 等 agent 都会读这个文件；Claude Code 读 `CLAUDE.md`，里面只有一行：

::: code-group

```md [CLAUDE.md]
@AGENTS.md
```

:::

项目有了自己的约定（业务术语、接口规范），直接写进 `AGENTS.md` 末尾的「本项目的约定」。

## 脚本 {#scripts}

| 脚本                          | 做什么                     |
| ----------------------------- | -------------------------- |
| `pnpm dev`                    | 启动开发服务器             |
| `pnpm build`                  | 构建                       |
| `pnpm verify`                 | 完整检查：同时跑下面各项   |
| `pnpm typecheck`              | 类型检查                   |
| `pnpm lint` / `pnpm lint:fix` | lint：只检查 / 自动修复    |
| `pnpm lint:style`             | 样式检查                   |
| `pnpm depcheck`               | 依赖检查                   |
| `pnpm knip`                   | 未使用的文件、导出和依赖   |
| `pnpm i18n`                   | 界面文案（x18n check）     |
| `pnpm test`                   | 测试                       |
| `pnpm test:repeat`            | 改动影响到的测试跑 10 遍   |
| `pnpm test:e2e`               | 用真实浏览器打开每个页面   |
| `pnpm turbo:check`            | `turbo.json` 有没有配错    |
| `pnpm format`                 | 用 Prettier 格式化全部文件 |

`pnpm verify` 检查整个项目，包括 `packages/` 下的包：typecheck 和 test 由 [turbo](#turbo) 跑根目录和各个包自己的脚本；`lint` 从根目录跑，包里的文件用包自己的 `eslint.config.ts`。单独跑的 `pnpm typecheck`、`pnpm test` 只查根目录的应用。每项检查在什么时候运行，见 [日常开发流程](./workflow)。`pnpm test:repeat` 不在 `verify` 里，新写或改过测试时跑，见 [时过时不过的测试](./workflow#repeat)。

## 业务代码放在哪 {#src}

`src/` 按层组织，依赖只能从左往右：

```mermaid
flowchart LR
  router[router/] --> pages[pages/] --> components[components/] --> composables[composables/] --> stores[stores/] --> api[api/] --> base[types/ · utils/]
```

比如页面可以用组件，组件不能反过来引用页面。有一处例外：组件不能直接调用 `api/`，要经过 `composables/` 或 `stores/`。越界的引用会被 `pnpm depcheck` 拦下，报错里写明该把代码挪到哪一层。

生成的项目里只有 `router/`、`pages/` 和起始页那个请求示例用到的几层，其余目录用到时再建。每一层放什么、能引用谁，见 [Vue 预设](/reference/depcheck/vue#layers)。

## 页面和路由 {#pages}

路由用 vue-router 的约定式路由：不写路由表，`src/pages/` 的目录结构就是访问路径。页面写复杂了，拆出来的组件放在页面旁边的 `components/` 里，不生成路由：

```
src/pages/
  index.vue              → /
  users/
    index.vue            → /users
    [id].vue             → /users/:id
    __tests__/           测试
    components/          users 下的页面拆出来的组件
      UserTable/
        index.vue
```

- 组件是一个目录，目录名就是组件名（大驼峰），根组件是里面的 `index.vue`，拆出来的部分放旁边。`src/components/` 也一样，由 `pnpm lint` 检查，见 [组件目录](/reference/eslint/ruleset#vue-components)
- 测试放在源文件旁边的 `__tests__/`，不和源文件平铺，也由 `pnpm lint` 检查，见 [测试放在哪](/reference/eslint/ruleset#tests-directory)
- 页面文件不能被其他文件 import，放错位置的组件会被 `pnpm depcheck` 拦下，见 [`views-only-in-router`](/reference/depcheck/vue#views-only-in-router)
- `users.vue` 和 `users/` 同时存在时，`users.vue` 是父路由，必须写 `<RouterView />`，否则子页面空白，由 `pnpm lint` 检查，见 [约定式路由的父路由](/reference/eslint/ruleset#vue-pages)
- 路由名是大驼峰（`users/[id].vue` → `UsersId`，首页是 `Root`），跳转按名字写：`{ name: 'UsersId', params: { id } }`。两个页面得到同一个名字时直接报错，见 [路由名](/reference/vite/conventions#file-routes-names)
- 路由名和参数有类型，写在生成的 `src/route-map.d.ts` 里。它在 `pnpm dev` / `pnpm build` 时更新，增删页面后先跑一次再跑 `pnpm verify`，忘了更新时 `pnpm test` 会报错

路由名的写法、meta 怎么写等细节见项目里的 `docs/pages.md`。

## 接口数据和 mock {#data}

模板固定用这几个库，同一件事不引入第二个：

| 库                                                                    | 做什么                                                     | 放在哪                                                                   |
| --------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| [TanStack Query](https://tanstack.com/query)（Vue 版）                | 服务端数据的请求、缓存、失效                               | `composables/` 里封装成 `useXxx`                                         |
| 请求层 `@local/http`（基于 [ky](https://github.com/sindresorhus/ky)） | 发请求：超时、统一的错误、token、401、解包                 | `api/` 里用 `api/http.ts` 的 `http` 实例，见下面的 [请求层](#http)       |
| [MSW](https://mswjs.io/)                                              | 拦截请求返回 mock 数据，开发时在浏览器里，测试时在 Node 里 | `src/mocks/`，业务代码不能引用它                                         |
| [`@ruleo/frame`](/reference/frame)                                    | 逐帧执行的动画：所有组件共用一个循环，先读 DOM 再写 DOM    | 用到的地方直接引入；直接调 `requestAnimationFrame` 会被 `pnpm lint` 拦下 |
| [es-toolkit](https://es-toolkit.dev/)                                 | 原生 API 没有的工具函数（`debounce`、`isEqual` 等）        | 哪一层都能用；lodash 等同类库会被 `pnpm lint` 拦下                       |

加一个接口的顺序：`types/` 写接口数据的类型 → `api/` 写请求函数 → `mocks/handlers.ts` 按类型写 mock → `composables/` 用 `useQuery` 封装 → 页面调用。

接口数据默认直接用后端的字段名（包括 `snake_case`），不为了换个写法做转换。数据本身要处理，或要合并多个来源时才在 `api/` 里转换，原因见 [架构决策：应用分层](/design/decisions/layering)。

- 开发时用不用 mock 由 `.env.development` 的 `VITE_ENABLE_MOCK` 决定，后端接口能用了就改成 `false`。生产构建里没有 mock 的代码，也没有 worker 脚本
- 测试里没写 mock 的请求直接失败；某个测试要换一种返回时，用 `server.use(...)` 覆盖
- 开发时页面右下角有 TanStack Query 开发工具的按钮，能看到每个查询的缓存和状态

用法见项目里的 `docs/http.md`，agent 照着写。为什么选这几个、怎么接进模板，见 [架构决策：模板的数据请求和工具库](/design/decisions/data-libraries)。

### 用生成器新建代码 {#generators}

页面、组件、接口这几类代码有固定的写法，项目里装好了 [`ruleo`](/cli/)，用生成器新建，不用从空文件写起：

```sh
pnpm ruleo generate list                               # 有哪些生成器、名字怎么写
pnpm ruleo generate new page 'users/[id]'              # 页面
pnpm ruleo generate new page-component users/UserTable # 只给 users 这组页面用的组件
pnpm ruleo generate new component UserCard             # 几组页面都能用的组件
pnpm ruleo generate new api user --set url=users       # 接口：类型、请求函数、useUserList
pnpm ruleo generate new hook useCounter                # 组合式函数
pnpm ruleo generate new store sidebar                  # Pinia store
```

每个都带测试。它只新建文件、不改已有的，所以新建页面后还要用 `x18n apply` 加上标题的文案、跑一次 `pnpm build` 更新路由类型，新建接口后要补 mock。用法见 [ruleo：generate](/cli/usage#generate)。

### 请求层 {#http}

请求层是项目里的本地包 `packages/http`，接口函数的写法和 ky 一样：

```ts
// src/api/users.ts
import { http } from '@/api/http'

export async function fetchUsers(signal?: AbortSignal): Promise<User[]> {
  return await http.get('users', { signal }).json<User[]>()
}
```

- 包里只放机制：默认 15 秒超时，失败时统一抛 `RequestError`，用 `kind` 区分 `network` / `timeout` / `aborted` / `http` / `business` / `parse`
- 项目相关的配置写在 `src/api/http.ts`：现在只有接口地址前缀 `/api`。后端统一返回 `{ code, message, data }` 时的解包、token、401 之后做什么、错误上报，用到时传给 `createHttp`
- 重试只由 TanStack Query 负责：查询只重试连不上服务器和 5xx，最多 2 次，修改不重试
- 模板没有带失败提示：每个请求失败都要让用户看到，在页面上按 `isError` 显示，或选定组件库以后在 `main.ts` 统一弹提示。`error.message` 是给日志看的英文，不直接显示
- 应用里只有 `api/` 能引用 `@local/http`，请求库 ky 只能在包里用，由 `pnpm depcheck` 检查（[`http-package-only-in-api`](/reference/depcheck/vue#http-package-only-in-api)）
- 包可以改：缺少的机制加到包里，并在包里补测试；项目相关的内容不要写进包

上传要显示进度时，在 `src/api/http.ts` 里加一个 `upload`，写法和 `http.post()` 一样，多一个 `onProgress`：

```ts
// src/api/http.ts
export const upload = createUpload(http) // createUpload 来自 @local/http

// src/api/avatar.ts
await upload('avatar', { body: formData, onProgress: ({ loaded, total }) => {} }).json<Avatar>()
```

它只管发一个请求，token、解包、错误都和 `http` 一致。分片、并发、暂停、断点续传每个项目不一样，在 `composables/` 里用它拼出来；直传云存储时另建一个不带 token 的。这些写法都在项目的 `docs/http.md` 里。

::: info 为什么不用 ky 的 `onUploadProgress`
它靠流式请求体计算进度，Chromium 只允许在 HTTP/2 以上这样发，接口走 HTTP/1.1 时请求直接失败，而开发时的 mock 测不出来。所以 `http` 遇到这个选项会直接报错。详见 [架构决策：请求层](/design/decisions/http-layer#upload)。
:::

为什么做成本地包、为什么重试只在 TanStack Query，见 [架构决策：请求层](/design/decisions/http-layer)。

## 用真实浏览器检查 {#e2e}

类型检查、lint 和组件测试都不会真的启动应用：`main.ts` 写错一行，整页白屏，它们照样全部通过。`pnpm test:e2e` 补上这一块，先构建，再用 [Playwright](https://playwright.dev/) 打开每个不带参数的页面，确认有内容、没有未处理的错误。新增的页面自动检查到。

```ts [playwright.config.ts]
// 用真实浏览器跑的测试（pnpm test:e2e，e2e/ 目录）：先构建，再打开构建出来的应用

import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.cache/playwright',
  reporter: 'list',
  use: {
    // 用机器上装好的 Chrome，不另外下载浏览器；没有 Chrome 的机器（如 CI）先跑一次 pnpm exec playwright install chrome
    channel: 'chrome',
    // 由下面的 wait 从 vite preview 的输出里取得
    baseURL: process.env.PREVIEW_URL,
  },
  webServer: {
    command: 'vite build && vite preview',
    // 不带颜色，下面的正则才认得出地址。Playwright 会另外设 FORCE_COLOR，Node 为此反复警告，一并关掉
    env: { NO_COLOR: '1', NODE_NO_WARNINGS: '1' },
    // 端口被占用时 vite preview 会换一个，所以从输出里读地址，不写死端口
    wait: { stdout: /Local:\s+(?<preview_url>http:\S+)/ },
  },
})
```

- 用的是机器上装好的 Chrome。没有时（比如 CI）先跑一次 `pnpm exec playwright install chrome`
- 构建出来的应用没有 mock，也没有后端，所有接口都当作连不上：页面这时也要显示点什么，比如「加载失败，重试」
- 要检查具体的操作流程，在 `e2e/` 里接着写用例

为什么只检查构建结果、为什么用 Playwright，见 [架构决策：真实浏览器冒烟测试](/design/decisions/e2e)。

## 起始页 {#welcome-page}

`pnpm dev` 打开的是一个起始页，在 `src/pages/index.vue`，它就是首页 `/`，样式全是 Tailwind 的类名。点「Hello World」按钮会请求接口，先显示请求中，再换成接口返回的问候语，每次换一种语言，走完整的请求流程：`types/greeting.ts` → `api/greeting.ts` → `composables/useGreeting.ts` → 页面，由 `mocks/handlers.ts` 模拟。构建出来的应用里没有 mock，点了会显示「请求失败」。

开始写自己的页面时，直接改写 `index.vue` 和 `__tests__/index.test.ts`，用不到的请求示例一起删掉，其他页面在 `src/pages/` 下按访问路径新建。

应用默认只有深色，背景和文字颜色写在 `src/style.css`，新页面不写颜色也看得清。要浅色或切换主题，由项目自己实现。

项目里一个测试文件都没有时，`pnpm test` 会因为找不到测试而失败。删掉起始页的测试后，记得加上你自己页面的测试。

## 下一步 {#next}

- [日常开发流程](./workflow)：这些检查分别在什么时候运行
- [调整规则](./customize)：嫌某条规则太严时怎么改
