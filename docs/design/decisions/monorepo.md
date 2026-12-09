# Monorepo：pnpm workspace + Turborepo

- 状态：已采纳
- 日期：2026-11-04

## 背景

项目需要同时维护主应用、基础组件库、共享的 tsconfig 和 lint 规则。这些东西如果分散在多个仓库，规则改动要逐个发版、逐个升级，很难保证"所有包用的是同一套约束"。

## 决策

- 用 pnpm workspace 管理多包：`apps/*` 放应用，`packages/*` 放共享包，`docs` 放文档站
- 用 Turborepo 编排任务（`build` / `typecheck` / `lint` / `test` / `depcheck`），见根目录 `turbo.json`
- 内部包之间用 `workspace:*` 引用，包名统一 `@ruleo/xxx`
- 根目录提供 `pnpm verify`：`turbo run typecheck lint depcheck knip test turbo:check --continue --output-logs=errors-only`（`knip`、`turbo:check` 是根目录任务，见 [Knip](./knip)、[turbo 配置](./turbo-discover)）

## 原因

- **pnpm**：严格的 `node_modules` 结构，包里没声明的依赖用不了，能尽早暴露幽灵依赖；workspace 协议原生支持内部包互相引用。
- **Turborepo**：配置量小，按 `inputs` 计算缓存，没改动的包直接命中缓存。lint 任务额外把 `.oxlintrc.json`、`packages/eslint-config/oxlintrc.json` 和 `packages/eslint-config/src/**` 列为输入，规则一改，所有包的 lint 缓存自动失效。test 任务 `dependsOn: ["transit"]`（`transit` 是不对应脚本的空任务，自己依赖 `^transit`）：应用直接引用 workspace 包的源码，依赖包的文件一改，依赖它的包的测试缓存随之失效。
- **`pnpm verify` 作为唯一验收入口**：人和 AI 改完代码都跑同一条命令。`--continue` 让所有任务都跑完，一次看到全部错误；`errors-only` 只输出失败信息，减少噪音（对 AI 的上下文尤其重要）。
- 内部包（如 `@ruleo/eslint-config`）直接以源码导出（`exports` 指向 `src/index.ts`），不需要预先构建，改了就能用。

## 代价与约束

- 内部包不构建意味着它们只能被同一工具链（Vite / TS bundler 解析）消费；要发布到 npm 的包需要补构建步骤。`@ruleo/eslint-config` 已经这样做（2026-11-12）：`exports` 仍指向源码，`publishConfig.exports` 指向 tsdown 构建的 `dist/`，`pnpm pack` / `pnpm publish` 前由 `prepack` 自动构建，所以必须用 pnpm 发布。
- 新增包时要记得加 `lint`、`typecheck`、`test` 等脚本，否则 `pnpm verify` 不会覆盖到它；pre-commit 的 `typecheck` 规则也是执行各包的 `typecheck` 脚本（见 [Git hooks](./git-hooks)）。

## 参考

[matt pocock: monorepo + turborepo](https://www.youtube.com/watch?v=hRyU0bN7qhw)
