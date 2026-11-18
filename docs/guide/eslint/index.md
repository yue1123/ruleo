# ESLint

`@ruleo/eslint-config` 是一套共享的 lint 规则。项目里写一行 `defineConfig(...)`，就能用上 JavaScript、TypeScript、import、排序、测试、React / Vue 等五百多条规则。

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, react: true })
```

## 为什么要一套共享的规则

项目约定（只用命名导出、类型导入写 `import type`、测试里不准留 `.only`）如果只写在文档或 CLAUDE.md 里，就要靠人和 AI agent 自觉遵守。写成 lint 规则后，编辑器里写代码时就能看到，提交和 CI 时会被拦下。

规则做成 npm 包、各项目只引用它，是为了不让每个项目各配一份、越改越不一样：规则有改进时，升级包版本就能拿到。

## 一次 lint 的经过

规则多了，lint 就慢；AI agent 每改一次代码都会跑 lint，慢了大家就不想跑。所以 lint 由两个工具接力完成：

```mermaid
flowchart LR
  run([pnpm lint]) --> ox[oxlint<br/>约 80 条常见规则<br/>先给出反馈] --> es[ESLint<br/>其余 400 多条<br/>开启缓存]
  class ox ghHit
```

oxlint 用 Rust 写成，很快，但不支持全部 ESLint 插件。所以规则以 ESLint 配置为准，oxlint 只先跑其中最常见的一部分，同一条规则只由一个工具执行。细节见 [与 oxlint 分工](./oxlint)。

## 按你要做的事阅读

**在已接入的项目里写代码**：只需要读 [处理 lint 报错](./fixing)。碰到不认识的规则，到 [Lint 规则](/reference/eslint/rules) 页搜规则名，看它为什么这样要求、正反例是什么。

**把它接入一个项目**：按 [接入项目](./setup) 的五步做完，再按需读 [定制规则](./customize)。想知道规则集里都有什么、为什么比常见的预设严，读 [规则集的构成](/reference/eslint/ruleset)。

**修改这个包本身**：读 [维护本包](/contributing/eslint)。改规则之前，先读 [规则集的构成](/reference/eslint/ruleset) 和 [与 oxlint 分工](./oxlint)。

选型的来龙去脉（为什么 ESLint 为主、为什么不生成 oxlint 配置）记录在 [架构决策：Lint](/design/decisions/lint)。
