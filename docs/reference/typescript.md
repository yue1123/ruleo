# tsconfig 预设

`@ruleo/ts-config` 的 6 个预设。所有预设都继承 `base.json`，只在 `jsx`、`types`、`lib` 等少数选项上不同。怎么选、怎么写项目里的 tsconfig，见 [TypeScript 配置](/guide/typescript)。

| 预设                 | 继承        | `jsx`                               | `types`                         | `tsBuildInfoFile`                    |
| -------------------- | ----------- | ----------------------------------- | ------------------------------- | ------------------------------------ |
| `base.json`          | —           | 不设                                | 不设                            | `tsconfig.tsbuildinfo`               |
| `react-app.json`     | `base.json` | `react-jsx`                         | `vite/client`、`vitest/globals` | `tsconfig.react-app.tsbuildinfo`     |
| `react-library.json` | `base.json` | `react-jsx`                         | `vitest/globals`                | `tsconfig.react-library.tsbuildinfo` |
| `vue-app.json`       | `base.json` | `preserve` + `jsxImportSource: vue` | `vite/client`、`vitest/globals` | `tsconfig.vue-app.tsbuildinfo`       |
| `vue-library.json`   | `base.json` | `preserve` + `jsxImportSource: vue` | `vitest/globals`                | `tsconfig.vue-library.tsbuildinfo`   |
| `node.json`          | `base.json` | 不设                                | `node`                          | `tsconfig.node.tsbuildinfo`          |

`tsBuildInfoFile` 都在 `${configDir}/node_modules/.cache/tsc/` 下，`${configDir}` 是使用方 tsconfig 所在的目录。每个预设的文件名都不同：同一个包里继承不同预设的 tsconfig 不会写同一个文件、互相覆盖。

## base.json {#base}

不偏向任何框架，项目一般不直接继承它。

| 分类     | 选项                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 目标环境 | `target: ES2022`，`lib: [ES2022, DOM, DOM.Iterable]`                                                                                    |
| 模块     | `module: ESNext`，`moduleResolution: Bundler`，`moduleDetection: force`，`verbatimModuleSyntax`，`isolatedModules`，`resolveJsonModule` |
| 严格检查 | `strict`，`noUncheckedIndexedAccess`，`noUnusedLocals`，`noUnusedParameters`，`noFallthroughCasesInSwitch`                              |
| 不开启   | `exactOptionalPropertyTypes: false`                                                                                                     |
| 输出     | `noEmit`，`skipLibCheck`                                                                                                                |
| 增量     | `incremental`，`tsBuildInfoFile: ${configDir}/node_modules/.cache/tsc/tsconfig.tsbuildinfo`                                             |

几个对写代码影响最大的：

- `noUncheckedIndexedAccess`：数组下标、Record 取值的结果带上 `undefined`，要处理「取不到」的情况
- `verbatimModuleSyntax`：只当类型用的导入必须写 `import type`
- `moduleDetection: force`：没有 import / export 的文件也按模块处理，避免 `Cannot redeclare block-scoped variable`

## react-app.json / react-library.json {#react}

```json
{
  "extends": "./base.json",
  "compilerOptions": {
    "tsBuildInfoFile": "${configDir}/node_modules/.cache/tsc/tsconfig.react-app.tsbuildinfo",
    "jsx": "react-jsx",
    "types": ["vite/client", "vitest/globals"]
  }
}
```

`react-library.json` 相同，只是 `types` 只有 `vitest/globals`，`tsBuildInfoFile` 是 `tsconfig.react-library.tsbuildinfo`。

## vue-app.json / vue-library.json {#vue}

```json
{
  "extends": "./base.json",
  "compilerOptions": {
    "tsBuildInfoFile": "${configDir}/node_modules/.cache/tsc/tsconfig.vue-app.tsbuildinfo",
    "jsx": "preserve",
    "jsxImportSource": "vue",
    "types": ["vite/client", "vitest/globals"]
  }
}
```

`vue-library.json` 相同，只是 `types` 只有 `vitest/globals`，`tsBuildInfoFile` 是 `tsconfig.vue-library.tsbuildinfo`。类型检查用 `vue-tsc`。

## node.json {#node}

给运行在 Node 上的文件用：配置文件、脚本、只在 Node 上运行的工具包。

```json
{
  "extends": "./base.json",
  "compilerOptions": {
    "tsBuildInfoFile": "${configDir}/node_modules/.cache/tsc/tsconfig.node.tsbuildinfo",
    "lib": ["ES2023"],
    "types": ["node"],
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true
  }
}
```

- `types` 是 `node`：项目要装 `@types/node`，没装时报 `TS2688: Cannot find type definition file for 'node'`
- `lib` 没有 `DOM`：Node 上的代码用不到浏览器 API
- `erasableSyntaxOnly` + `allowImportingTsExtensions`：配合 Node 原生的类型擦除直接运行 `.ts`，所以不能用 `enum`、`namespace`、参数属性，相对导入可以带 `.ts` 后缀
- `tsBuildInfoFile` 用不同的文件名：同一个包的 `tsconfig.json` 和 `tsconfig.node.json` 不会互相覆盖

使用方的 `types` 会整个替换这里的列表，不是追加。
