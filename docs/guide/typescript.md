# TypeScript 配置

`@ruleo/ts-config` 管类型检查的选项。严格模式等选项都在包里的预设（`vue-app.json` 这类现成的 tsconfig）里，项目里只有几个很短的 tsconfig。

## 项目里的配置 {#config}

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
  "include": ["vite.config.ts", "eslint.config.ts", "stylelint.config.ts", ".dependency-cruiser.ts"]
}
```

:::

`create-ruleo` 生成的项目已经带上这三个文件和 `typecheck` 脚本。已有的项目见 [在已有项目里接入](#setup)。

- `tsconfig.json`：只做入口，不检查任何文件。编辑器从它的 `references` 找到每个文件归哪一份管；没有它，配置文件会被当成不属于任何项目，在编辑器里报「找不到名称 process」，命令行却是通过的
- `paths`：`@/` 别名只写这一处，Vite 会顺着 `references` 读到它；依赖检查要在 `.dependency-cruiser.ts` 里写 `tsConfig: 'tsconfig.app.json'`。写相对路径，不写 `baseUrl`（TypeScript 6 会报错）；`vite.config.ts` 里不要再写 `resolve.alias`，见 [conventions() 选项](/reference/vite/conventions#paths)
- `types`：不用 import 就能用的类型，比如 `import.meta.env`、测试里的 `describe`。要加一项时，原有的也要写上
- `include`：漏了 `src/**/*.vue`，类型检查照样通过，`pnpm dev` 却起不来，见 [include 漏了 .vue](./vite/fixing#vue-include)
- `tsconfig.node.json` 的 `include`：新增的配置文件或脚本，要加进这个列表才会被检查

::: info 为什么 `@/` 别名要每个项目自己写
放进预设以后依赖检查读不懂，会把所有 `@/` 开头的引用报成找不到文件，所以留在项目里。详见 [架构决策：TypeScript 配置](/design/decisions/typescript)。
:::

## 预设里开了什么 {#options}

所有预设都继承 `base.json`。写代码时最常碰到的是这几项：

| 选项                                   | 写代码时的影响                                                       |
| -------------------------------------- | -------------------------------------------------------------------- |
| `strict`                               | 全套严格检查：参数没写类型会报错，不会悄悄变成 `any`                 |
| `noUncheckedIndexedAccess`             | 用下标取值，结果可能是 `undefined`，要先判断再用                     |
| `verbatimModuleSyntax`                 | 只当类型用的导入要写 `import type`，漏写时 `pnpm lint:fix` 会补上    |
| `noUnusedLocals`、`noUnusedParameters` | 没用到的变量和参数会报错。要留着占位的参数，名字前加下划线：`_title` |

以第二项为例，`names` 是一个 `string[]`：

```ts
const first = names[0] // 类型是 string | undefined，数组可能是空的
first.charAt(0) // error TS18048: 'first' is possibly 'undefined'.
first?.charAt(0) // 处理了取不到的情况，不再报错
```

全部选项见 [tsconfig 预设](/reference/typescript#base)。

## 为什么分成两份 {#two-configs}

`src/` 里的代码跑在浏览器里，配置文件跑在 Node 里，能用的 API 不一样，所以各用一个 tsconfig：

```mermaid
flowchart LR
  src["src/ 下的代码和测试<br/>按浏览器环境检查"] --> a["tsconfig.app.json<br/>能用 document，不能用 process"] -->|继承| app[vue-app.json] -->|继承| base["base.json<br/>严格模式等通用选项"]
  cfg["vite.config.ts 等配置文件<br/>跑在 Node 里"] --> b["tsconfig.node.json<br/>能用 process，不能用 document"] -->|继承| nd[node.json] -->|继承| base
  class a,b ghHit
```

在 `src/` 里写 `process.env` 会报 `TS2591: Cannot find name 'process'`。报错建议把 `node` 加进 `types`，不要照做：浏览器里没有 `process`，读环境变量用 `import.meta.env`。

::: details 配置文件里不能写 enum {#erasable}
`enum`、`namespace` 和构造函数的参数属性都不能写，类型检查会报 `TS1294`。`stylelint.config.ts` 和 `.dependency-cruiser.ts` 由 Node 直接加载，Node 只擦掉类型标注，不做编译，这些写法它运行不了。
:::

## 日常使用 {#daily}

```sh
pnpm typecheck   # vue-tsc 查 src/，tsc 查配置文件
```

类型错误在编辑器里实时提示，`git commit` 和 `pnpm verify` 时也会检查，见 [日常开发流程](./workflow#matrix)。`pnpm dev` 和 `pnpm build` 不做类型检查。

::: info 为什么 TypeScript 固定在 `~6.0`
`pnpm install` 提示 TypeScript 有 7.x 可用时，先不要升：typescript-eslint 还不支持 TypeScript 7，升上去以后依赖类型信息的 lint 规则会失效。详见 [架构决策：TypeScript 配置](/design/decisions/typescript)。
:::

::: details 增量检查的缓存 {#incremental}
预设开启了 `incremental`，再次检查时只重新检查改过的部分。上次的结果写在 `node_modules/.cache/tsc/` 下，每个预设一个文件名（如 `tsconfig.vue-app.tsbuildinfo`、`tsconfig.node.tsbuildinfo`），跟着 `node_modules` 一起被 gitignore，不用另外处理。

同一个包里的两个 tsconfig 要继承不同的预设（一个继承 `node.json`、另一个继承 `vue-app.json` 之类），否则会写同一个文件、互相覆盖。
:::

## 在已有项目里接入 {#setup}

新建项目不用做这一节，用 [`create-ruleo` 创建](./getting-started) 的项目已经配好了。要一次接入全部工具，见 [接入已有项目](./existing-project)。

### 1. 安装依赖 {#install}

```sh
pnpm add -D @ruleo/ts-config typescript@~6.0 @types/node
pnpm add -D vue-tsc   # 只有 Vue 项目需要
```

- `@types/node`：给 `tsconfig.node.json` 用
- `vue-tsc`：代替 `tsc` 检查 `src/`。它认识 `.vue` 文件，不用再写 `declare module '*.vue'` 这类声明
- `typescript@~6.0`：先不要装 7.x，原因见 [日常使用](#daily)

### 2. 选预设 {#presets}

应用的 `src/` 继承 `vue-app.json` / `react-app.json`，组件库的 `src/` 继承 `vue-library.json` / `react-library.json`，跑在 Node 上的配置文件、脚本、工具包继承 `node.json`。

### 3. 写 tsconfig {#write}

照 [项目里的配置](#config) 写，再按项目调整：

- React 项目：`extends` 换成 `@ruleo/ts-config/react-app.json`，`include` 只写 `"src"`
- 没接入 `@ruleo/vite-config`：删掉 `types` 这一行，预设里的两项就够了
- `tsconfig.node.json` 的 `include`：只列项目里真有的配置文件

::: details 只用 VitePress 的项目 {#vitepress}
`vue-app.json` 的 `types` 要求项目装了 `vite` 和 `vitest`。只用 VitePress 的项目（比如文档站）没有直接装它们，pnpm 下找不到 `vite/client`，要把 `types` 换成 `["vitepress/client"]`。
:::

### 4. 添加 typecheck 脚本 {#scripts}

::: code-group

```json [package.json]
{
  "scripts": {
    "typecheck": "vue-tsc -p tsconfig.app.json && tsc -p tsconfig.node.json"
  }
}
```

:::

React 项目把 `vue-tsc` 换成 `tsc`。脚本名要叫 `typecheck`：提交时 Git hooks 调用的就是它，见 [Git hooks：typecheck](/reference/git-hooks/rules#typecheck)。

## 下一步 {#next}

- 每个预设的完整选项：[tsconfig 预设](/reference/typescript)
- 想放宽某个选项：[调整规则](./customize#tools)
