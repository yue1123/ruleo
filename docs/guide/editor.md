# 编辑器设置

生成的项目已经带了 `.vscode/`：推荐的扩展和保存时自动修复的设置。用 VS Code 打开项目，按提示安装推荐的扩展，就配好了。之后问题在写代码时实时显示，保存时自动修复、格式化。

没看到安装提示时，在扩展面板里搜 `@recommended`。已有的项目照这一页新建 `.vscode/extensions.json` 和 `.vscode/settings.json`。

## 扩展 {#extensions}

| 扩展           | 在编辑器里做什么        |
| -------------- | ----------------------- |
| oxc            | 显示 oxlint 的问题      |
| ESLint         | 显示 ESLint 的问题      |
| Stylelint      | 显示样式检查的问题      |
| Prettier       | 保存时格式化            |
| Vue (Official) | `.vue` 的类型检查和提示 |
| Vitest         | 在编辑器里运行测试      |

oxc 和 ESLint 两个都要装：同一条规则只由其中一个工具执行，见 [与 oxlint 分工](./eslint/oxlint)。

依赖检查没有编辑器提示，跑 `pnpm verify` 时才报出来，见 [日常开发流程](./workflow#matrix)。

::: details 已有的项目：`.vscode/extensions.json` 的完整内容

```json
{
  "recommendations": [
    "oxc.oxc-vscode",
    "dbaeumer.vscode-eslint",
    "stylelint.vscode-stylelint",
    "esbenp.prettier-vscode",
    "Vue.volar",
    "vitest.explorer"
  ]
}
```

React 项目去掉 `Vue.volar`。

:::

## 设置 {#settings}

::: code-group

```json [.vscode/settings.json]
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.oxc": "explicit",
    "source.fixAll.eslint": "explicit",
    "source.fixAll.stylelint": "explicit"
  },
  "eslint.validate": ["javascript", "javascriptreact", "typescript", "typescriptreact", "vue"],
  "stylelint.validate": ["css", "scss", "vue"],
  "typescript.tsdk": "node_modules/typescript/lib",
  "js/ts.tsdk.path": "node_modules/typescript/lib",
  "js/ts.tsdk.promptToUseWorkspaceVersion": true,
  "explorer.fileNesting.enabled": true,
  "explorer.fileNesting.expand": false,
  "explorer.fileNesting.patterns": {
    "package.json": "pnpm-*.yaml, turbo.json, .nvmrc",
    "eslint.config.*": ".oxlintrc.json, stylelint.config.*, .prettier*, knip.config.*, .dependency-cruiser.*, x18n.config.*",
    ".gitignore": "lefthook.yml",
    "tsconfig.json": "tsconfig.*.json",
    ".env": ".env.*",
    "AGENTS.md": "CLAUDE.md"
  }
}
```

:::

- 前两项：保存时用 Prettier 格式化，和 `pnpm format` 一样
- `source.fixAll.*`：保存时应用 oxlint、ESLint、Stylelint 的自动修复，相当于对当前文件跑 `pnpm lint:fix` 和 `pnpm lint:style --fix`。修复全部做完后才轮到格式化
- `eslint.validate`、`stylelint.validate`：扩展只检查列出的文件类型。Stylelint 扩展默认不查 `.vue` 和 `.scss`，所以要写上。这份设置所有模板共用，Vue 和 React 的文件类型都列上了，项目里没有的类型不影响
- `typescript.tsdk`、`js/ts.tsdk.*` 三项：让编辑器用项目里装的 TypeScript（`~6.0`），和 `pnpm typecheck` 一致。VS Code 询问是否使用项目里的版本时，同意即可。`typescript.tsdk` 是 `js/ts.tsdk.path` 的旧名字，留给旧版 VS Code
- `explorer.fileNesting.*`：文件树里把配置文件按用途收在常用的文件下面，默认收起，根目录只剩十来项。`package.json` 下面是依赖和运行环境（`pnpm-*.yaml`、`turbo.json`、`.nvmrc`），`eslint.config.ts` 下面是各项检查的配置（oxlint、Stylelint、Prettier、Knip、依赖检查、x18n），`.gitignore` 下面是 Git hooks（`lefthook.yml`），另外 `tsconfig.*.json`、`.env.*`、`CLAUDE.md` 分别收在 `tsconfig.json`、`.env`、`AGENTS.md` 下面。项目里没有的文件不影响；新加了配置文件，在对应的一组里补上它的名字

::: info 为什么不写成一项 `"source.fixAll"`

笼统的 `source.fixAll` 会把所有扩展提供的修复都带上，其中包括 Prettier 扩展的 `source.fixAll.prettier`（"Format with Prettier"）。这些修复都在保存前的同一份文本上计算，再依次应用：Prettier 先改了换行和缩进，ESLint 的修改还按原来的位置插入，就会插到错的地方，留下乱码。逐个写出 kind，格式化只由 `editor.formatOnSave` 执行，它在所有修复之后运行。

:::

::: details monorepo 等情况要补的设置

- monorepo：加一项 `"eslint.workingDirectories": [{ "mode": "auto" }]`，让扩展按包运行 ESLint，才能找到每个包自己的 `eslint.config.ts`
- 要检查 `.html` 里的样式：`stylelint.validate` 里加上 `"html"`

:::

## 编辑器里看到的和命令行不一样 {#mismatch}

| 现象                                   | 怎么办                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 改了配置文件或升级了依赖，提示还是旧的 | 运行命令「ESLint: Restart ESLint Server」或「Stylelint: Restart Stylelint Server」                                 |
| 看不到 oxlint 的问题                   | 没装 oxc 扩展                                                                                                      |
| `.vue`、`.scss` 里的样式没有提示       | 设置里缺 `stylelint.validate`                                                                                      |
| Stylelint 没有提示，或者和命令行对不上 | 先 `pnpm install`。扩展用项目里装的 stylelint，找不到时改用全局安装的，都没有就不检查                              |
| 类型报错和 `pnpm typecheck` 不一样     | 打开一个 `.ts` 文件，运行命令「TypeScript: Select TypeScript Version...」，选工作区的版本（Use Workspace Version） |

::: details monorepo 里 ESLint 找不到配置，或报 `No tsconfigRootDir was set`

- ESLint 找不到配置：设置里缺 `eslint.workingDirectories`，见 [设置](#settings) 里的折叠块
- 报 `No tsconfigRootDir was set`：某个包的 `eslint.config.ts` 没传 `tsconfigRootDir`，见 [ESLint 常见问题](./eslint/faq#tsconfig-root-dir)

:::
