# 编辑器设置

各项检查都能在 VS Code 里实时看到，保存时自动修复。这一页把各个包需要的扩展和设置放在一起，按项目实际接入了哪些包取用。

依赖检查（dependency-cruiser）要读完整个项目才能判断，没有编辑器里的实时提示，见 [处理依赖检查报错](./depcheck/fixing#where)。

## 扩展 {#extensions}

| 扩展                                                                                        | 用途                    | 什么时候需要            |
| ------------------------------------------------------------------------------------------- | ----------------------- | ----------------------- |
| [oxc](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode)                   | 显示 oxlint 的问题      | 接入了 ESLint 配置      |
| [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint)        | 显示 ESLint 的问题      | 接入了 ESLint 配置      |
| [Stylelint](https://marketplace.visualstudio.com/items?itemName=stylelint.vscode-stylelint) | 显示 stylelint 的问题   | 接入了 Stylelint 配置   |
| [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)      | 保存时格式化            | 项目用 Prettier（推荐） |
| [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar)             | `.vue` 的类型检查和提示 | Vue 项目                |
| [Vitest](https://marketplace.visualstudio.com/items?itemName=vitest.explorer)               | 在编辑器里运行测试      | 可选                    |

oxc 和 ESLint 两个扩展都要装：同一条规则只由一个工具执行（见 [与 oxlint 分工](./eslint/oxlint)），oxlint 的问题只在 oxc 扩展里显示，ESLint 扩展只显示 ESLint 的问题。

可以把它们写进 `.vscode/extensions.json`，团队成员打开项目时会收到安装提示：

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

## 设置 {#settings}

在 `.vscode/settings.json` 里打开保存时修复：

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll": "explicit",
    "source.fixAll.stylelint": "explicit"
  },
  "eslint.workingDirectories": [{ "mode": "auto" }],
  "eslint.validate": ["javascript", "javascriptreact", "typescript", "typescriptreact", "vue"],
  "stylelint.validate": ["css", "scss", "vue", "html"],
  "typescript.tsdk": "node_modules/typescript/lib"
}
```

逐项说明：

- `source.fixAll`：保存时应用 oxlint 和 ESLint 的自动修复，效果和 `pnpm lint:fix` 一样
- `source.fixAll.stylelint`：保存时应用 stylelint 的自动修复（属性顺序、减弱动态效果）
- `eslint.workingDirectories`：让扩展按包运行 ESLint，monorepo 里才能找到每个包自己的 `eslint.config.ts`
- `stylelint.validate`：Stylelint 扩展默认只检查 `.css` 和 PostCSS 文件，不写这一项的话 `.vue` 里的 `<style>` 和 `.scss` 不会有提示
- `typescript.tsdk`：使用项目里装的 TypeScript（固定为 `~6.0`），而不是编辑器自带的版本

没接入的包，对应的设置去掉即可。

## 编辑器里看到的和命令行不一样 {#mismatch}

先按顺序排查：

1. **重启语言服务**：改了 `eslint.config.ts`、`stylelint.config.ts` 或升级了依赖后，运行命令「ESLint: Restart ESLint Server」或「Stylelint: Restart Stylelint Server」
2. **ESLint 找不到配置**：确认设置里有 `"eslint.workingDirectories": [{ "mode": "auto" }]`
3. **编辑器报 `No tsconfigRootDir was set`**：某个包的 `eslint.config.ts` 没传 `tsconfigRootDir`，见 [ESLint 常见问题](./eslint/faq#tsconfig-root-dir)
4. **`.vue` 里的样式没有提示，命令行能报出来**：设置里缺 `stylelint.validate`
5. **oxlint 的问题看不到**：没装 oxc 扩展
6. **stylelint 版本不对**：确认扩展用的是项目里的 stylelint（18 及以上），而不是扩展自带的旧版本
