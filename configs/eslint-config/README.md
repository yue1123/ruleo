# @ruleo/eslint-config

共享的 lint 规则：ESLint 为主，oxlint 先跑其中最常见的一批，同一条规则只由一个工具执行。支持 TypeScript、Vue、React。只管写法对不对、是否一致，格式交给 Prettier。

本文只是速查。完整的文档在文档站的「ESLint」，源文件在仓库的 [`docs/guide/eslint/`](https://github.com/yue1123/ruleo/blob/main/docs/guide/eslint/index.md)。为什么这么选，见 [Lint 决策](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/lint.md)。

## 使用

需要 Node 22.22.2+、24.15+ 或 26+，ESLint 10.4 及以上。

1. 安装（各个插件是本包的依赖，不用另外装；`jiti` 让 ESLint 能加载 TypeScript 写的配置）：

   ```sh
   pnpm add -D eslint oxlint jiti @ruleo/eslint-config
   ```

2. 在项目根目录新建 `.oxlintrc.json`。不能省，ESLint 要读它来关掉 oxlint 已经在执行的规则：

   ```json
   {
     "$schema": "./node_modules/oxlint/configuration_schema.json",
     "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
     "env": { "builtin": true, "es2026": true, "browser": true },
     "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage"]
   }
   ```

3. 新建 `eslint.config.ts`。React 项目把 `vue: true` 换成 `react: true`：

   ```ts
   import { defineConfig } from '@ruleo/eslint-config'

   export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
   ```

4. 在 `package.json` 加脚本：

   ```json
   {
     "scripts": {
       "lint": "oxlint --deny-warnings && eslint . --max-warnings 0",
       "lint:fix": "oxlint --fix && eslint . --fix"
     }
   }
   ```

每一步的说明、monorepo 里放在哪、怎么开缓存，见 [接入 ESLint](https://github.com/yue1123/ruleo/blob/main/docs/guide/eslint/setup.md)。

## 选项

`defineConfig` 的第一个参数：

| 选项                      | 默认值  | 说明                                                     |
| ------------------------- | ------- | -------------------------------------------------------- |
| `tsconfigRootDir`         | 必填    | 固定写 `import.meta.dirname`                             |
| `vue`                     | `false` | 对 `.vue` 开启 Vue 规则                                  |
| `react`                   | `false` | 对 `.jsx` / `.tsx` 开启 React 规则                       |
| `tailwind`                | 不开启  | 传 `{ entryPoint }` 开启类名检查                         |
| `tanstackQuery`           | `false` | 开启 TanStack Query 的用法检查                           |
| `ignores`                 | `[]`    | 额外忽略的 glob                                          |
| `requireImportExtensions` | `[]`    | 由 Node 直接运行的其他文件（glob），要求相对导入写明后缀 |
| `oxlint`                  | `true`  | 传 `false` 时不使用 oxlint，全部规则由 ESLint 执行       |

## 调整规则

在后面追加 ESLint 原生的配置，写法和 ESLint 官方文档一样：

```ts
export default defineConfig(
  { tsconfigRootDir: import.meta.dirname, vue: true },
  { rules: { 'no-console': 'off' } },
)
```

规则由 oxlint 执行时要改 `.oxlintrc.json`，见 [与 oxlint 分工](https://github.com/yue1123/ruleo/blob/main/docs/guide/eslint/oxlint.md)。更多写法见 [定制 ESLint 规则](https://github.com/yue1123/ruleo/blob/main/docs/guide/eslint/customize.md)，每条规则管什么见 [Lint 规则](https://github.com/yue1123/ruleo/blob/main/docs/reference/eslint/rules.md)。

## 开发

目录结构、怎么加规则、测试怎么写，见 [维护本包](https://github.com/yue1123/ruleo/blob/main/docs/contributing/eslint.md)。
