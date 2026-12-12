# ruleo

前端工程基建：共享的 lint、构建、依赖检查、Git hooks 配置，以 npm 包的形式装进使用方的项目。

## Lint

**分工**：
同一条检查只由 oxlint 或 ESLint 其中一个执行，另一个工具里关掉它。
_Avoid_：去重、双跑

**等价规则**：
不同插件里查同一个问题、但名字和实现都不同的两条规则（如 oxlint 的 `react/jsx-key` 和 `@eslint-react/no-missing-key`）。**分工**时算作同一条检查。
_Avoid_：重复规则、对应规则

**扩展规则**：
typescript-eslint 里和 ESLint 核心规则同名的规则（如 `@typescript-eslint/no-unused-vars`）。oxlint 用一条核心规则同时覆盖核心规则和它的扩展规则。
_Avoid_：TS 版规则
