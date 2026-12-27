# @ruleo/ts-config

共享的 tsconfig 预设：开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax` 等严格选项，按 React / Vue / Node 分成几个现成的配置，项目里的 tsconfig 只需要 `extends` 一行。

本文只是速查。完整的文档在文档站的「TypeScript 配置」，源文件在仓库的 [`docs/guide/typescript.md`](https://github.com/yue1123/ruleo/blob/main/docs/guide/typescript.md)，每个预设的选项见 [`docs/reference/typescript.md`](https://github.com/yue1123/ruleo/blob/main/docs/reference/typescript.md)，本地用 `pnpm docs:dev` 查看。

## 使用

```sh
pnpm add -D typescript @ruleo/ts-config
```

```json
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src", "src/**/*.vue"]
}
```

## 预设

| 预设                 | 用在                                            |
| -------------------- | ----------------------------------------------- |
| `vue-app.json`       | Vue 应用的 `src/`（类型检查用 `vue-tsc`）       |
| `vue-library.json`   | Vue 组件库                                      |
| `react-app.json`     | React 应用的 `src/`                             |
| `react-library.json` | React 组件库                                    |
| `node.json`          | 在 Node 上运行的文件：配置文件、脚本、Node 工具 |
| `base.json`          | 以上预设的共同部分，项目一般不直接继承          |

- 有浏览器代码的项目用两个 tsconfig：`tsconfig.json` 继承上面的应用或组件库预设，`tsconfig.node.json` 继承 `node.json`
- 预设里没有 `paths`，`@/` 别名由项目自己写；不要用 `baseUrl`
- 项目里写 `types` 会整个替换预设里的列表，原有的几项要一起写上
- 开启了 `incremental`，上次的结果写在项目的 `node_modules/.cache/tsc/` 下
