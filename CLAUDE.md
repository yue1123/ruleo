# ruleo

探索 AI 时代前端架构的实验项目：pnpm monorepo + Turborepo，应用内部采用传统分层架构，并用工具把分层约束固化为硬规则。

## 常用命令（在仓库根目录执行）

- `pnpm verify`：**改完代码必须跑**。并行执行 typecheck + lint + depcheck + test，失败时也会跑完所有任务，只输出错误。
- `pnpm dev`：启动开发服务器（apps/web，Vite）
- `pnpm build`：构建所有包
- `pnpm lint:fix`：自动修复（import 排序等大部分问题可自动修复，先跑它再手动改）
- `pnpm lint:sync`：**修改 `packages/eslint-config/src/` 下任何规则后必须跑**，重新生成 `.oxlintrc.json`
- `pnpm lint:inspect`：在浏览器里查看 ESLint 实际执行的规则（分工后，oxlint 负责的规则显示为 off）；`pnpm lint:inspect:all` 查看拆分前的完整规则集。这是给人看的网页；agent 查规则请用 `eslint --print-config <文件>` 或 `packages/eslint-config/test/__snapshots__/rules.*.txt`
- `pnpm docs:dev` / `pnpm docs:build`：文档站（VitePress，`docs/`）
- 单个包：`pnpm --filter @ruleo/web test`、`pnpm --filter @ruleo/ui lint`

## 目录结构

```
apps/web/            # 主应用（React + Vite）
packages/ui/         # @ruleo/ui 基础组件库，业务代码的 UI 原子组件都从这里取
packages/tsconfig/   # 共享 tsconfig（strict + noUncheckedIndexedAccess）
packages/eslint-config/  # 共享 lint 规则（唯一来源），oxlint 配置由它生成
packages/lefthook-config/ # 共享 Git hooks 配置（lefthook），根目录 lefthook.yml 通过 extends 引用
docs/                # 文档站（VitePress），docs/decisions/ 记录架构选型原因
.oxlintrc.json       # 生成文件，不要手改
```

## Lint 分工（oxlint + ESLint）

- 规则只在 `packages/eslint-config/src/` 中定义（默认规则集参考 witheslint：js / typescript strict / unicorn / import / jsdoc / perfectionist / react / vue）
- `pnpm lint:sync` 用 `@oxlint/migrate` 把 oxlint 支持的规则生成到 `.oxlintrc.json`；ESLint 末尾自动关闭这些规则，**每条规则只由一个工具执行**
- 每个包的 `lint` = `oxlint`（快，先跑）`&&` `eslint`（只跑 oxlint 不支持的：perfectionist、@eslint-react、部分 unicorn、no-restricted-syntax 等）
  - ESLint 开了缓存（`node_modules/.cache/eslint/`，按文件内容判断），规则变化时缓存会自动失效
  - `lint` 只检查不修改文件，修复用 `lint:fix`（`pnpm verify` 不能改动代码）
- 插件保留社区通用前缀（`@typescript-eslint/`、`unicorn/`、`import/`、`react-hooks/`、`vue/`），不做重命名；`import/` 实际由 eslint-plugin-import-x 提供
- 每个包的 `eslint.config.ts` 必须传 `tsconfigRootDir: import.meta.dirname`（必填）：编辑器的 ESLint 扩展在同一进程加载多个包的配置，不传时 typescript-eslint 会推断出多个候选目录而报 `No tsconfigRootDir was set` 解析错误（CLI 每个包单独一个进程，复现不了）
- 框架按包开启：React 项目 `defineConfig({ tsconfigRootDir: import.meta.dirname, react: true })`，Vue 项目同理传 `vue: true`
  - `.vue` 的 `<script>` 部分（含 TS、unicorn、部分 vue 规则）由 oxlint 执行，`<template>` 规则只能由 ESLint 执行
  - `.vue` 的解析由 Vue 官方的 `@vue/eslint-config-typescript` 处理（create-vue 同款），`<script>` 必须写 `lang="ts"`（`vue/block-lang`）；允许 `export default`（Options API）
  - `defineConfigWithVueTs` 只包住 Vue 自己的配置（见 `src/vue.ts`），不要包整份配置：它会把 `consistent-type-imports` 视为类型感知规则，对所有 `.ts` 开启 projectService，lint 变慢且不在 tsconfig 中的文件会解析失败
  - 注意：`.oxlintrc.json` 是全仓库共用的，oxlint 侧的 React 规则作用于所有 `.tsx`、Vue 规则作用于所有 `.vue`，不受各包的 `react` / `vue` 开关影响
- 格式化由 Prettier 负责，lint 中不含格式类规则
- 编辑器：`.vscode/` 推荐了 oxc、ESLint、Prettier、Vue、Vitest 扩展，保存时格式化并应用自动修复，使用项目固定的 TypeScript 版本

### lint 配置的测试（`packages/eslint-config/test/`，随 `pnpm verify` 运行）

| 层       | 文件                                  | 检查什么                                                                                          |
| -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1 样例   | `expectations.test.ts` + `fixtures/`  | 真实运行 oxlint + ESLint，每个 `// expect: 规则名` 标记（作用于下一行）恰好报一次，且没有多余报错 |
| 2 完整性 | `coverage.test.ts`                    | 每类文件：分工后规则不重复、不丢失，oxlint 的级别和选项与源配置一致                               |
| 3 快照   | `snapshot.test.ts` + `__snapshots__/` | 每类文件每条规则由谁执行、级别、选项                                                              |

- 改了规则或升级插件后快照变化是预期的：先看 diff 确认变化合理，再 `pnpm --filter @ruleo/eslint-config test -u` 更新
- 新增文件类型的放宽规则（如新的 glob）时，在 `test/helpers.ts` 的 `REPRESENTATIVE_FILES` 里加一个代表文件
- 新增关键规则时，在 `fixtures/` 里加一个违规样例和 `// expect:` 标记；没有标记的样例文件应当零报错
- 文档站「Lint 规则」页（`docs/rules/`）的数据在构建时由 `docs/.vitepress/loaders/rules.data.ts` 生成，没有手写的规则列表：
  - 规则列表由 `test/rule-catalog.ts` 从规则配置计算（与快照共用 `effectiveRulesForFile`）。`rule-catalog.test.ts` 为配置中每个 `files` glob 造样例路径，保证 `REPRESENTATIVE_FILES` 覆盖了每种规则设置；失败时按提示补代表文件
  - 规则说明的中文翻译在 `test/rule-descriptions.zh.json`（记录翻译时的英文原文）。**新增规则或升级插件后**，若 `rule-catalog.test.ts` 报缺少或过期的中文说明，按报错里给出的英文原文补译或更新
  - 规则的正反例来自 `fixtures/examples/<id>/`：`bad*` 反例带 `// expect:` 标记，`good*` 正例零报错，并在 `test/rule-examples.ts` 的 `RULE_EXAMPLES` 中登记标题、分类和原因
- oxlint 与 ESLint 的规则名对应关系在 `src/oxlint.ts` 的 `toEslintRuleNames`（如 `react/rules-of-hooks` → `react-hooks/rules-of-hooks`）

## apps/web 分层规则

依赖只能从上往下，由 `apps/web/.dependency-cruiser.cjs` 强制检查：

```
router → pages → components → hooks → api / stores → types / utils
```

| 目录          | 放什么                                                               | 不能做什么             |
| ------------- | -------------------------------------------------------------------- | ---------------------- |
| `router/`     | 路由表                                                               | —                      |
| `pages/`      | 页面组件，组合 components + hooks                                    | 不能引用 router        |
| `components/` | 可复用的业务组件，数据通过 props 传入                                | 不能直接调用 api       |
| `hooks/`      | 业务逻辑；服务端数据用 TanStack Query 封装                           | 不能引用 UI 层         |
| `api/`        | 请求函数 + DTO → 领域模型转换，统一使用 `utils/http.ts` 的 `request` | 只能依赖 types / utils |
| `stores/`     | zustand，**只放客户端 UI 状态**                                      | 服务端数据不要放这里   |
| `types/`      | 领域模型类型                                                         | 不能依赖任何层         |
| `utils/`      | 纯函数                                                               | 只能依赖 types         |

新增功能时参照现有的完整链路：`types/user.ts → api/user.ts → hooks/useUsers.ts → components/UserCard.tsx → pages/UserListPage.tsx → router/index.tsx`。

## 代码约定

- 只用命名导出，禁止 `export default`（配置文件除外），由 lint 检查
- 应用内用 `@/` 别名引用 `src/`；跨包用 `@ruleo/xxx`
- 类型导入使用 `import type`
- 测试和源文件放在一起：`Xxx.tsx` 旁边放 `Xxx.test.tsx`（Vitest + Testing Library，已开启 globals）
- 新增 UI 原子组件放 `packages/ui/src/`，并在 `src/index.ts` 中导出

## 已知约束

- 所有配置和脚本都用 TS 写（`eslint.config.ts`、`vite.config.ts`、`packages/eslint-config/**/*.ts`）：
  - 每个包有两个 tsconfig：`tsconfig.json` 管 `src/`（浏览器，无 Node 类型）；`tsconfig.node.json` 管配置文件（Node）
  - `packages/eslint-config` 不构建，由 Node 原生类型擦除直接运行：相对导入必须带 `.ts` 后缀，只能用可擦除语法（不能用 `enum`、`namespace`、参数属性）
  - ESLint 通过 jiti 加载 `eslint.config.ts`
- TypeScript 固定为 `~6.0`：typescript-eslint 目前还不支持 TS 7
- tsconfig 里不要用 `baseUrl`（TS 6 已废弃），`paths` 写相对路径 `./src/*`
- 共享 tsconfig 开启了 `incremental`，`tsBuildInfoFile` 用 `${configDir}` 写到各包的 `node_modules/.cache/tsc/`（`base.json` / `node.json` 文件名不同）；新增共享 tsconfig 时也要给它一个不重名的 `tsBuildInfoFile`
- `packages/eslint-config/src/globs.ts` 只能用花括号 glob（`**/*.{ts,tsx}`），不能用 extglob（`?([cm])ts`）：oxlint 不支持，会让规则静默失效（`lint:sync` 会检查）
- 规则选项里不要用正则字面量，用字符串：正则无法序列化到 `.oxlintrc.json`

## Git hooks（lefthook，试验中）

- 通用规则在 `packages/lefthook-config/`：每条规则一个文件，按 hook 放在 `src/` 下的同名目录（`src/pre-commit/`、`src/commit-msg/`），入口 `lefthook.yml` 按顺序组合，每个文件做什么见该包的 `README.md`
- 本地 hooks 只检查这次提交的增量（暂存的文件、受影响的包），没有 pre-push；完整检查（`pnpm verify`）靠手动运行和远端 CI
- 根目录 `lefthook.yml` 只引用入口，再排除故意违规的 `packages/eslint-config/test/fixtures/**`；本仓库特有的 job 也写在这里，合并后根目录的 job 先执行
- pre-commit 依次是：只读检查（禁止文件、密钥、关键路径、lockfile）→ oxlint / ESLint / stylelint / Prettier（自动修复并重新暂存，跳过压缩产物）→ typecheck（只查暂存改动所在的包和依赖它们的包，经 turbo 执行各包的 `typecheck` 脚本，新包要提供这个脚本；这些包里有未暂存的改动或未跟踪的文件时会报错，先 `git add` 或 stash）
- 输出只有失败的 job（入口的 `output: [failure]`），全部通过时不输出。VS Code 的 Git 弹窗只显示错误输出的第一行，所以脚本失败时第一行必须是一句完整的说明
- 规则自动识别 agent（Claude Code 会设置 `AI_AGENT`、`CLAUDECODE`）：`risky-paths`（改关键配置）对 agent 是阻断。被拦住时先尝试去掉这些改动；确实需要的，停下来把清单和理由告诉用户，由用户运行 `approve`，**不要自己运行**
- 有判定逻辑的规则写成 `src/scripts/<规则名>.sh`（POSIX sh，可单独运行测试），yml 里只调用；只调用一个工具的规则保持内联
- 测试在 `packages/lefthook-config/test/`（随 `pnpm verify` 运行）：配置结构 / 脚本 / 端到端（临时仓库里真实的 `git commit`）三层。改规则行为时先加用例，新规则至少一个「拦下」和一个「放行」的端到端用例
- hook 失败时按 `fail_text` 的提示修复，**不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过**
- 关闭共享规则用 hook 级别的 `exclude_tags`（tag 与规则文件同名）；不要写只有部分字段的同名 job，过不了 `lefthook validate`
- `extends` 路径相对仓库根目录而不是当前文件，写错会被静默忽略；改完用 `pnpm exec lefthook dump` 确认合并结果
- 根 `package.json` 的 `prepare` 在 `pnpm install` 后自动安装 hooks；手动触发调试用 `pnpm exec lefthook run pre-commit --no-auto-install`

## 文档

- 做出新的架构选型、或推翻已有选型时，在 `docs/decisions/` 下新增/更新一篇（格式见 `docs/decisions/index.md`），并在 `docs/.vitepress/config.ts` 的 sidebar 中加链接
- 被推翻的决策不删除，状态改为"已废弃"并链接到新决策

## 提交信息

用 Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:` / `chore:` 等）。简单改动只写一行标题；涉及多处的改动，空一行后用 2～5 条 `- ` 列出改了哪几点，每条一句话，不罗列文件名、不写大段说明（由 `commit-body` hook 检查）。不加 `Co-Authored-By: Claude …` 之类的署名行。
