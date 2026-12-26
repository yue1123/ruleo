# ESLint

`@ruleo/eslint-config` 检查 `.ts`、`.vue` 等文件里的代码：写错的代码、不一致的写法、项目约定。五百多条规则都在包里，项目里只有两个很短的文件。

## 项目里的配置 {#config}

::: code-group

```ts [eslint.config.ts]
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

```json [.oxlintrc.json]
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  // 规则来自 @ruleo/eslint-config；这里只写规则以外的设置（oxlint 的 extends 不继承 env 和 ignorePatterns）
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": {
    "builtin": true,
    "es2026": true,
    "browser": true
  },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage", "**/.turbo"]
}
```

:::

`create-ruleo` 生成的项目已经带上这两个文件和 `lint`、`lint:fix` 脚本。已有的项目见 [接入 ESLint](./setup)。

- `tsconfigRootDir`：必填，固定写 `import.meta.dirname`
- `vue: true`：开启 Vue 规则。React 项目写 `react: true`
- `.oxlintrc.json`：规则来自 `extends`，这里只写运行环境和要忽略的目录

## 它检查什么 {#what}

| 类别           | 例子                                                               | 能自动修复吗 |
| -------------- | ------------------------------------------------------------------ | ------------ |
| 几乎肯定写错了 | 自己赋值给自己、`if` 和 `else if` 写了相同的条件                   | 大多不能     |
| 写法不一致     | import 的顺序、类型导入没写 `import type`、字符串用加号拼接        | 能           |
| 项目约定       | 只用命名导出，不用 `export default`                                | 不能         |
| 绕过检查的写法 | `any`、没写原因的 `eslint-disable`、测试里留下的 `.only` / `.skip` | 大多不能     |
| 框架           | Vue 模板和组件的写法、模板的无障碍；React 的 hooks 规则            | 部分能       |

格式（缩进、引号、换行）不归它管，交给 Prettier。

每条规则由谁执行、为什么这样要求、正反例是什么，在 [Lint 规则](/reference/eslint/rules) 页按名字搜。

## 两个工具接力 {#relay}

```mermaid
flowchart LR
  run([pnpm lint]) --> ox[oxlint<br/>最常见的一批规则<br/>很快] --> es[ESLint<br/>其余全部规则<br/>开启缓存]
  class ox ghHit
```

`pnpm lint` 先跑 oxlint，再跑 ESLint。同一条规则只由其中一个执行，不会报两次。平时不用关心这个分工，只有一处要知道：想调整的规则由 oxlint 执行时，要改 `.oxlintrc.json`，见 [与 oxlint 分工](./oxlint)。

::: info 为什么用两个工具
ESLint 插件全，但慢；oxlint 用 Rust 写成，很快，但不支持全部插件。所以规则以 ESLint 的配置为准，oxlint 只先跑其中最常见的一批，让第一批反馈几乎不用等。选型的过程见 [架构决策：Lint](/design/decisions/lint)。
:::

## 日常使用 {#daily}

```sh
pnpm lint       # 只检查，不改文件
pnpm lint:fix   # 自动修复能修的，报出剩下的
```

编辑器保存时和 `git commit` 时也会自动修复，见 [日常开发流程](../workflow)。warning 和 error 一样会让 `pnpm lint` 失败。

## 下一步 {#next}

- 报错了：[处理 ESLint 报错](./fixing)
- 想关掉或调整一条规则：[定制 ESLint 规则](./customize)
- 遇到奇怪的情况：[常见问题](./faq)
