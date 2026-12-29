# Monorepo：pnpm workspace + Turborepo

- 状态：已采纳
- 日期：2026-11-04

## 背景

项目需要同时维护主应用、基础组件库、共享的 tsconfig 和 lint 规则。这些东西如果分散在多个仓库，规则改动要逐个发版、逐个升级，很难保证"所有包用的是同一套约束"。

## 决策

- 用 pnpm workspace 管理多包：`playground/*` 放验证用的应用，`configs/*` 放配置预设，`packages/*` 放其他共享包（命令行工具、运行时包），`docs` 放文档站（2026-12-11 修订，原先应用放 `apps/*`、所有共享包都在 `packages/*`，见下文「修订：配置预设单独成目录」）
- 用 Turborepo 编排任务（`build` / `typecheck` / `lint` / `test` / `depcheck`），见根目录 `turbo.json`
- 内部包之间用 `workspace:*` 引用，包名统一 `@ruleo/xxx`
- 根目录提供 `pnpm verify`：`turbo run typecheck lint depcheck knip test turbo:check --continue --output-logs=errors-only`（`knip`、`turbo:check` 是根目录任务，见 [Knip](./knip)、[turbo 配置](./turbo-discover)）

## 原因

- **pnpm**：严格的 `node_modules` 结构，包里没声明的依赖用不了，能尽早暴露幽灵依赖；workspace 协议原生支持内部包互相引用。
- **Turborepo**：配置量小，按 `inputs` 计算缓存，没改动的包直接命中缓存。lint 任务额外把 `.gitignore`、`.oxlintrc.json`、`configs/eslint-config/oxlintrc.json` 和 `configs/eslint-config/src/**` 列为输入，规则或忽略一改，所有包的 lint 缓存自动失效。test 任务 `dependsOn: ["transit"]`（`transit` 是不对应脚本的空任务，自己依赖 `^transit`）：应用直接引用 workspace 包的源码，依赖包的文件一改，依赖它的包的测试缓存随之失效。
- **`pnpm verify` 作为唯一验收入口**：人和 AI 改完代码都跑同一条命令。`--continue` 让所有任务都跑完，一次看到全部错误；`errors-only` 只输出失败信息，减少噪音（对 AI 的上下文尤其重要）。
- 内部包（如 `@ruleo/eslint-config`）直接以源码导出（`exports` 指向 `src/index.ts`），不需要预先构建，改了就能用。

## 代价与约束

- 内部包不构建意味着它们只能被同一工具链（Vite / TS bundler 解析）消费；要发布到 npm 的包需要补构建步骤。`@ruleo/eslint-config` 已经这样做（2026-11-12）：`exports` 仍指向源码，`publishConfig.exports` 指向 tsdown 构建的 `dist/`，`pnpm pack` / `pnpm publish` 前由 `prepack` 自动构建，所以必须用 pnpm 发布。
- 新增包时要记得加 `lint`、`typecheck`、`test` 等脚本，否则 `pnpm verify` 不会覆盖到它；pre-commit 的 `typecheck` 规则也是执行各包的 `typecheck` 脚本（见 [Git hooks](./git-hooks)）。

## 修订：配置预设单独成目录（2026-12-11） {#revision-configs}

共享包越来越多，`packages/` 里配置预设（ts / eslint / stylelint / depcruise / lefthook / vite）和命令行工具、运行时包混在一起，看目录分不出哪些是在配置文件里引用的。改为：

- `configs/`：配置预设，使用方在 `eslint.config.ts`、`tsconfig.json`、`vite.config.ts`、`lefthook.yml` 这类配置文件里引用，包名统一 `@ruleo/xxx-config`
- `packages/`：其他共享包，包括命令行工具 `create`、`turbo-discover`（后来并进了 `cli`，见 [turbo 配置](./turbo-discover#revision-cli)）和进产物的 `frame`、`tailwind-utilities`
- 名字带 `-config` 却不是配置的两个包同时改名：`@ruleo/turbo-config` → `@ruleo/turbo-discover`（包名和命令名一致），`@ruleo/tailwind-config` → `@ruleo/tailwind-utilities`（v4 下它是一组 `@utility` 工具类，会编译进产物）
- 目录名和包名去掉 `@ruleo/` 后保持相同，按包名搜索能直接找到目录
- `apps/` 改名为 `playground/`，下面按框架分成 `vue/` 和 `react/`（包名 `@ruleo/playground-vue`、`@ruleo/playground-react`）：里面的应用不是要交付的产品，只用来试用和验证共享包、模板，叫 `apps` 容易被当成主业务应用。共享包按 Vue / React 两套提供预设（依赖检查的两个预设、ESLint 的 `vue` / `react` 开关），改了哪套就到对应的目录里试

只动了仓库里的目录，包名之外使用方看不到变化。已经发布过的 `@ruleo/turbo-config`、`@ruleo/tailwind-config` 不会自动迁移，使用方要换成新包名。

## 参考

[matt pocock: monorepo + turborepo](https://www.youtube.com/watch?v=hRyU0bN7qhw)
