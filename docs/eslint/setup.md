# 接入项目

按下面五步接入。文档按 pnpm 项目编写，没有适配其他包管理器。

monorepo 和单包项目的区别只有一处：`.oxlintrc.json` 放在**仓库根目录**，`eslint.config.ts` 和 lint 脚本放在**每个包**里。单包项目两者都在根目录。

## 1. 安装依赖 {#install}

```sh
pnpm add -D eslint oxlint jiti @ruleo/eslint-config
```

- `eslint`（10 及以上）是必需的 peer 依赖
- `oxlint` 是可选的 peer 依赖，不装就全部由 ESLint 执行，见 [与 oxlint 分工：不使用 oxlint](./oxlint#without-oxlint)
- `jiti` 让 ESLint 能加载 TypeScript 写的 `eslint.config.ts`；配置文件写成 `eslint.config.mjs` 时不需要

各个插件（typescript-eslint、unicorn、perfectionist……）是本包的 `dependencies`，不用自己装。

monorepo 里 oxlint 装在仓库根目录即可，ESLint 装在每个要 lint 的包里。

## 2. 创建 oxlint 配置 {#oxlint}

在**仓库根目录**新建 `.oxlintrc.json`：

```json
{
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": { "builtin": true, "es2026": true, "browser": true },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage"]
}
```

规则都在 `extends` 引用的文件里，这里只写 `env` 和 `ignorePatterns`：oxlint 的 `extends` 不继承这两项，要自己写。

## 3. 创建 ESLint 配置 {#eslint}

在要 lint 的包里新建 `eslint.config.ts`：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname })
```

React 项目加 `react: true`，Vue 项目加 `vue: true`：

```ts
export default defineConfig({ tsconfigRootDir: import.meta.dirname, react: true })
```

`tsconfigRootDir` 是必填的，每个包都传 `import.meta.dirname`。不传时，编辑器同时打开多个包会报解析错误，原因见 [常见问题](./faq#tsconfig-root-dir)。

ESLint 会从这个目录向上找最近的 `.oxlintrc.json`，关掉 oxlint 已经在跑的规则。找不到时直接报错，所以第 2 步不能省。

## 4. 添加 lint 脚本 {#scripts}

在同一个包的 `package.json` 里：

```json
{
  "scripts": {
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content"
  }
}
```

- oxlint 在前：它快，常见错误先报出来
- `--deny-warnings` / `--max-warnings 0`：warning 也算失败。warning 多是能自动修复的问题，跑一次 `lint:fix` 就没了，不应该留在代码里
- `--cache-strategy content`：按文件内容判断缓存是否有效。切分支、`git checkout` 会改动文件时间，按时间判断会让缓存白白失效

`lint` 只检查、不改文件，适合放进 CI 和 `pnpm verify`；`lint:fix` 用来自动修复。

### 编辑器 {#editor}

VS Code 装 [oxc](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode) 和 [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) 两个扩展，再在 `.vscode/settings.json` 里打开保存时修复：

```json
{
  "editor.codeActionsOnSave": { "source.fixAll": "explicit" },
  "eslint.workingDirectories": [{ "mode": "auto" }],
  "eslint.validate": ["javascript", "javascriptreact", "typescript", "typescriptreact", "vue"]
}
```

`eslint.workingDirectories` 让扩展按包运行 ESLint，monorepo 里才能找到每个包自己的配置。

## 5. 确认生效 {#verify}

新建一个故意违规的文件 `src/demo.ts`：

```ts
export default function demo(value: number) {
  let x = value
  x = x
  return x == 1
}
```

分别运行两个工具：

```sh
pnpm exec oxlint src/demo.ts
pnpm exec eslint src/demo.ts
```

两个工具报的应该是不同的问题。oxlint：

```
src/demo.ts:3:7: error eslint(no-self-assign): this expression is assigned to itself
```

ESLint：

```
  1:1   error  使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）  no-restricted-syntax
  4:12  error  Expected '===' and instead saw '=='                                eqeqeq
```

ESLint 的结果里没有 `no-self-assign`，说明分工生效了：这条规则由 oxlint 执行，ESLint 里已经关掉。确认完删掉这个文件。

## 下一步

- 把 [处理 lint 报错](./fixing) 发给团队里写代码的人（和 agent）：它讲的是接入之后每天会遇到什么
- 想调整规则：[定制规则](./customize)
- 搭配 Git hooks 在提交时自动检查和修复：[Git hooks 快速开始](/git-hooks/getting-started)
