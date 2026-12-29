# 接入 ESLint

新建项目不用照这页做：用 `create-ruleo` 创建的项目已经配好了，见 [快速开始](../getting-started)。这一页给已有项目用，一次接入全部工具见 [接入已有项目](../existing-project)。

下面五步都在项目根目录操作。monorepo 里只有位置不同：`.oxlintrc.json` 放仓库根目录，`eslint.config.ts` 和 lint 脚本放每个包里。

## 1. 安装依赖 {#install}

```sh
pnpm add -D eslint oxlint jiti @ruleo/eslint-config
```

各个插件（typescript-eslint、unicorn、perfectionist……）是 `@ruleo/eslint-config` 自己的依赖，不用另外装。

::: details 这几个包各自的作用，monorepo 里装在哪

- `eslint`（10.4 及以上）是必需的 peer 依赖
- `oxlint` 是可选的 peer 依赖，不装就全部由 ESLint 执行，见 [不使用 oxlint](./oxlint#without-oxlint)
- `jiti` 让 ESLint 能加载 TypeScript 写的 `eslint.config.ts`；配置文件写成 `eslint.config.mjs` 时不需要
- monorepo 里 oxlint 装在仓库根目录即可，ESLint 装在每个要 lint 的包里

:::

## 2. 创建 oxlint 配置 {#oxlint}

新建 `.oxlintrc.json`：

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  // 规则来自 @ruleo/eslint-config；这里只写规则以外的设置（oxlint 的 extends 不继承 env 和 ignorePatterns）
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": {
    "builtin": true,
    "es2026": true,
    "browser": true
  },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage"]
}
```

## 3. 创建 ESLint 配置 {#eslint}

新建 `eslint.config.ts`。React 项目把 `vue: true` 换成 `react: true`：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

- `tsconfigRootDir` 必填，固定写 `import.meta.dirname`。不传时编辑器会报解析错误，见 [ESLint 常见问题](./faq#tsconfig-root-dir)
- ESLint 从这个目录向上找最近的 `.oxlintrc.json`，关掉 oxlint 已经在执行的规则。找不到时直接报错，所以第 2 步不能省
- 用 Tailwind CSS 的项目再加一项 `tailwind`，见 [用 ESLint 检查类名](/guide/tailwind#lint)。全部选项见 [定制 ESLint 规则](./customize#options)

## 4. 添加 lint 脚本 {#scripts}

在 `package.json` 里：

```json
{
  "scripts": {
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content"
  }
}
```

`lint` 只检查、不改文件，放进 `pnpm verify` 和 CI；`lint:fix` 用来自动修复。

::: details 这两条脚本为什么这样写

- oxlint 在前：它快，常见错误先报出来
- `--deny-warnings` / `--max-warnings 0`：warning 也算失败。warning 多是能自动修复的问题，不应该留在代码里
- `--cache-strategy content`：按文件内容判断缓存是否有效。切分支会改动文件时间，按时间判断会让缓存白白失效

:::

## 5. 确认生效 {#verify}

新建一个故意违规的文件 `src/demo.ts`：

```ts
export default function demo(value: number) {
  let x = value
  x = x
  return x == 1
}
```

分别运行 `pnpm exec oxlint src/demo.ts` 和 `pnpm exec eslint src/demo.ts`，两个工具报的应该是不同的问题：

::: code-group

```txt [oxlint]
  × eslint(no-self-assign): this expression is assigned to itself
   ╭─[src/demo.ts:3:7]
 2 │   let x = value
 3 │   x = x
   ·       ─
 4 │   return x == 1
   ╰────
  help: Remove the self-assignment or assign to a different variable.
```

```txt [ESLint]
<项目>/src/demo.ts
  1:1   error  使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）  no-restricted-syntax
  4:12  error  Expected '===' and instead saw '=='        eqeqeq
```

:::

ESLint 的结果里没有 `no-self-assign`，说明分工生效了：这条规则由 oxlint 执行，ESLint 里已经关掉。确认完删掉这个文件。

## 下一步 {#next}

- 编辑器里实时看到问题、保存时修复：[编辑器设置](../editor)
- 提交时自动检查和修复：[接入 Git hooks](/guide/git-hooks/setup)
- 报错怎么读、怎么改：[处理 ESLint 报错](./fixing)
