# 排错与常见问题

碰到 lint 报错、想知道怎么读输出和处理，先看 [日常使用](./daily-use)。

## 接入与加载 {#setup}

### 报「从 xxx 向上没有找到 .oxlintrc.json」

ESLint 要读 oxlint 的配置，才知道哪些规则该关。在仓库根目录创建 `.oxlintrc.json`（见 [快速开始](./getting-started#oxlint)）；不用 oxlint 的话传 `oxlint: false`。

### 编辑器报 `No tsconfigRootDir was set` {#tsconfig-root-dir}

完整的报错是 `No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present`。原因是某个包的 `eslint.config.ts` 没传 `tsconfigRootDir`。

编辑器的 ESLint 扩展在同一个进程里加载多个包的配置，typescript-eslint 推断出多个候选目录，不知道用哪个。命令行每个包单独一个进程，所以复现不了。这也是 `tsconfigRootDir` 设为必填的原因：每个包都传 `import.meta.dirname`。

### 加载 `eslint.config.ts` 失败

ESLint 需要 `jiti` 才能加载 TypeScript 写的配置文件：`pnpm add -D jiti`。或者把配置文件改成 `eslint.config.mjs`。

### `.vue` 文件整个报解析错误

多半是 `<script>` 没写 `lang="ts"`。本包按 TypeScript 解析 `<script>`，见 [工作原理：Vue 文件怎么解析](./how-it-works#vue)。

## 规则的行为 {#rules}

### 在 eslint.config.ts 里改了规则，没生效

先确认这条规则是不是 oxlint 执行的（在 [Lint 规则](/rules/) 页看执行者）。是的话，要到 `.oxlintrc.json` 里改，见 [配置与定制](./configuration#oxlint-rules)。

不是的话，用 `pnpm exec eslint --print-config <文件>` 看这个文件上的实际设置：可能被后面的配置覆盖了，或者你写的 `files` 没匹配到这个文件。

### 修完 oxlint 的问题，又冒出 ESLint 的问题

`lint` 脚本是 `oxlint && eslint`，oxlint 失败时 ESLint 不会运行。见 [日常使用：读懂报错](./daily-use#read-output)。

### 包里没开 `react`，oxlint 却报了 React 规则

oxlint 的配置整个仓库共用，不认识各包的开关（见 [工作原理](./how-it-works#oxlint)）。不想让它检查某个目录时，在 `.oxlintrc.json` 的 `overrides` 里对这些文件关掉：

```json
{
  "overrides": [
    {
      "files": ["packages/legacy/**/*.tsx"],
      "rules": { "react-hooks/rules-of-hooks": "off" }
    }
  ]
}
```

### oxlint 报了一条 ESLint 配置里没有的规则

oxlint 的 `correctness` 分类会带进一些 ESLint 配置里没有的规则，比如 `oxc/*`。它们一般是有用的；有误报时在 `.oxlintrc.json` 里设为 `"off"`。

### `overrides` 里写的规则不生效

- `files` 只能用花括号写法（`**/*.{ts,tsx}`），不能用 extglob（`?([cm])ts`）：oxlint 不支持，会静默忽略
- 关掉 typescript-eslint、react-hooks 的规则时要用 ESLint 一侧的名字（`@typescript-eslint/xxx`、`react-hooks/xxx`），否则 ESLint 不会接手这条规则

## 编辑器 {#editor}

### 编辑器里看到的和命令行不一样

- 确认 `.vscode/settings.json` 里有 `"eslint.workingDirectories": [{ "mode": "auto" }]`，否则 monorepo 里找不到各包的配置
- 改了 `eslint.config.ts` 或升级了依赖后，运行命令「ESLint: Restart ESLint Server」
- oxlint 的问题由 oxc 扩展显示，ESLint 扩展只显示 ESLint 的问题；两个扩展都要装

## 已知的局限 {#limits}

- 压掉 oxlint 执行的规则的 `eslint-disable` 注释，过期了不会报出来（见 [工作原理](./how-it-works#directives)）
- oxlint 只承担约 80 条规则，大仓库里 ESLint 仍然是 lint 的主要耗时
- oxlint 的配置整个仓库共用，React、Vue 规则不受各包开关控制
- `.vue` 的 `<template>` 只能由 ESLint 检查
- 没有类型感知规则（需要完整类型信息的规则，如 `no-floating-promises`）：它们会让 ESLint 慢很多，类型问题交给 `tsc`
