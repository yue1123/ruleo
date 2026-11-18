# 接入 TypeScript 配置

`@ruleo/ts-config` 是一组共享的 tsconfig：开启 `strict`、`noUncheckedIndexedAccess` 等严格选项，按框架和用途分成几个预设。项目里的 tsconfig 只写 `extends` 和自己的 `paths`、`include`。

文档按 pnpm 项目编写。

## 1. 安装依赖 {#install}

```sh
pnpm add -D @ruleo/ts-config typescript@~6.0
```

Vue 项目还要装 `vue-tsc`，用它代替 `tsc` 做类型检查（`.vue` 文件不需要写 `declare module` shim）：

```sh
pnpm add -D vue-tsc
```

TypeScript 固定在 `~6.0`：typescript-eslint 还不支持 TS 7，升级后类型相关的 lint 会失效。

## 2. 选预设 {#presets}

| 预设                 | 用在哪里                                     |
| -------------------- | -------------------------------------------- |
| `react-app.json`     | React 应用的 `src/`                          |
| `react-library.json` | React 组件库的 `src/`                        |
| `vue-app.json`       | Vue 应用的 `src/`                            |
| `vue-library.json`   | Vue 组件库的 `src/`                          |
| `node.json`          | 运行在 Node 上的文件：配置文件、脚本、工具包 |

`*-app` 和 `*-library` 的区别只在 `types`：应用带 `vite/client` 和 `vitest/globals`，组件库只带 `vitest/globals`。每个预设的完整选项见 [tsconfig 预设](/reference/typescript)。

## 3. 写两个 tsconfig {#config}

每个包写两个 tsconfig，分开浏览器和 Node：

- `tsconfig.json` 管 `src/`，继承框架预设，没有 Node 类型。`src/` 里误用 `process`、`fs` 会直接报类型错误
- `tsconfig.node.json` 管配置文件（`vite.config.ts`、`eslint.config.ts` 等），继承 `node.json`

::: code-group

```jsonc [React：tsconfig.json]
{
  "extends": "@ruleo/ts-config/react-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
  },
  "include": ["src"],
}
```

```jsonc [Vue：tsconfig.json]
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
  },
  "include": ["src"],
}
```

```jsonc [tsconfig.node.json]
{
  "extends": "@ruleo/ts-config/node.json",
  "include": ["vite.config.ts", "eslint.config.ts", ".dependency-cruiser.ts"],
}
```

:::

写的时候注意：

- **`paths` 写相对路径 `./src/*`，不要写 `baseUrl`**：TS 6 已经废弃 `baseUrl`。路径别名只写在这里，`vite.config.ts` 不要再写一份 `resolve.alias`，见 [Vite：paths](/reference/vite/conventions#paths)
- **写 `types` 会整个替换预设里的列表**，不是追加。要加类型时把预设里原有的几项也写上，比如接入 `@ruleo/vite-config` 后：

  ```jsonc
  "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  ```

- **`node.json` 只允许可擦除的语法**（`erasableSyntaxOnly`），相对导入可以带 `.ts` 后缀（`allowImportingTsExtensions`），方便配置文件和脚本由 Node 直接运行。不能用 `enum`、`namespace`、构造函数的参数属性

## 4. 添加 typecheck 脚本 {#scripts}

在包的 `package.json` 里，两个 tsconfig 都要检查：

::: code-group

```json [React]
{
  "scripts": {
    "typecheck": "tsc -p tsconfig.json && tsc -p tsconfig.node.json"
  }
}
```

```json [Vue]
{
  "scripts": {
    "typecheck": "vue-tsc -p tsconfig.json && tsc -p tsconfig.node.json"
  }
}
```

:::

预设都设了 `noEmit`，只检查不产出文件。接入 Git hooks 后，提交时会对受影响的包运行这个脚本，所以脚本名要叫 `typecheck`，见 [Git hooks：typecheck](/reference/git-hooks/rules#typecheck)。

## 增量检查的缓存 {#incremental}

预设开启了 `incremental`，上次检查的结果写在每个包自己的 `node_modules/.cache/tsc/` 下：`tsconfig.json` 写 `tsconfig.tsbuildinfo`，`tsconfig.node.json` 写 `tsconfig.node.tsbuildinfo`。再次检查时 tsc 只重新检查变化的部分。

这个目录已经被 `node_modules` 的 gitignore 覆盖，不用另外处理。注意同一个包的两个 tsconfig 要继承不同的预设（如 `react-app.json` 和 `node.json`），否则会写同一个文件、互相覆盖。

## 只用 VitePress 的项目 {#vitepress}

`vue-app.json` 的 `types` 要求项目装了 `vite` 和 `vitest`。只用 VitePress 的项目（比如文档站）没有直接装它们，pnpm 下找不到 `vite/client`，要把 `types` 换掉：

```jsonc
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "types": ["vitepress/client"],
  },
}
```

## 下一步

- 每个预设的完整选项：[tsconfig 预设](/reference/typescript)
- 为什么开这些选项、为什么 Vue 配置不继承 `@vue/tsconfig`：[架构决策：TypeScript 配置](/design/decisions/typescript)
