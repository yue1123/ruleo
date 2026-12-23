# ruleo

探索 AI 时代前端架构的实验项目：pnpm monorepo + Turborepo，应用内部采用传统分层架构，并用工具把分层约束固化为硬规则。

## 常用命令（在仓库根目录执行）

- `pnpm verify`：**改完代码必须跑**。并行执行 typecheck + lint + depcheck + knip + test + turbo:check，失败时也会跑完所有任务，只输出错误。同时跑几个任务由 `turbo.json` 的 `concurrency` 定（3 个，再多测试会互相拖到超时，原因写在那里）。
- `pnpm knip`：找没人用的文件、导出和依赖（Knip，根目录一次分析所有包，约 1 秒）
- `pnpm ruleo turbo-discover`：**新增或改了 package.json 脚本后跑**，报告哪些脚本该进 turbo、怎么配（`--verbose` 看每个脚本的判断依据，`--patch` 把对 turbo.json 的改法输出成 git diff）。根目录的 `pnpm turbo:discover` / `turbo:check` 是它的别名
- `pnpm ruleo info`：项目结构（仓库形态、每个包的框架和脚本、分层表、目录约定），`--json` 给程序读，`pnpm ruleo info layers` 只看分层
- `pnpm ruleo check`：和 `pnpm verify` 查的是同一批（typecheck / lint / lint:style / depcheck / knip / test / i18n / turbo），结果统一成一种格式、能 `--json`；`--changed` 只查这次改动影响到的包，`pnpm ruleo check lint test` 只跑写了名字的子命令
- `pnpm ruleo ai [init <团队仓库> | pull | status | push | approve | auto-sync | role | pin | unpin | install | uninstall]`：把团队仓库里的 rules、skills、MCP、hooks 按各 AI 工具的格式同步进 Claude Code、Cursor、Copilot、Codex、Antigravity（参考 teamai-cli，数据在 `~/.ruleo/ai/`）
- `pnpm ruleo deps [list | update <依赖名…> | catalog <依赖名…>]`：列出可以升级的依赖（不能升的写明原因）、升级（含 catalog）、把几个包共用的依赖提取到 `pnpm-workspace.yaml` 的 catalog；`--patch` 只输出 git diff
- `pnpm ruleo i18n <x18n 的命令和参数>`：原样转给项目里装的 x18n（i18n 文案的查询、改名、补齐、翻译），`--help`、`--json` 也是它的；检查进 `pnpm ruleo check i18n`（各包的 `i18n` 脚本）
- `pnpm ruleo bug`：ruleo 自己出错时（报错里会提示）把最近的报错整理成 issue：终端里复制内容、打开预填好的新建 issue 页面，agent 里只输出
- `pnpm ruleo run <包> <脚本> [-- 参数]`：从任何目录运行某个包的脚本（等同于 `cd 包目录 && pnpm run`）；`pnpm ruleo run --json` 列出全部脚本。不写全包和脚本时打开给人用的选择列表，agent 里会直接报错
- `pnpm ruleo upgrade-template [--from <提交>]`：让用 `ruleo create` 创建的项目跟上新的模板（三方合并，给使用方项目用），`--patch` 只看改法
- `pnpm ruleo generate [list | new <生成器> <名字>]`：列出模板仓库里的生成器，按它新建页面、组件等代码（给使用方项目用，本仓库没有配置 `generate.source`）
- `pnpm dev`：启动开发服务器（playground/react，Vite）
- `pnpm build`：构建所有包
- `pnpm lint:fix`：自动修复（import 排序等大部分问题可自动修复，先跑它再手动改）
- `pnpm lint:inspect`：在浏览器里查看 ESLint 实际执行的规则（oxlint 负责的规则显示为 off）；`pnpm lint:inspect:all` 查看不分工时的完整规则集。这是给人看的网页；agent 查规则请用 `eslint --print-config <文件>` 或 `configs/eslint-config/test/__snapshots__/rules.*.txt`
- `pnpm docs:dev` / `pnpm docs:build`：文档站（VitePress，`docs/`）
- 单个包：`pnpm --filter @ruleo/playground-react test`、`pnpm --filter @ruleo/eslint-config lint`

## 目录结构

```
playground/react/    # 试用 React 侧共享包的应用（React + Vite，目前是调试模板用的 Hello World）
playground/vue/      # 试用 Vue 侧共享包的应用（Vue + Tailwind v4）：试 @ruleo/tailwind-utilities 的工具类、ESLint 的 tailwind 开关和多语言图片（src/assets/i18n/），以及模板采用的约定式路由（vue-router 5 内置，`src/pages/`，页面拆出的组件在旁边的 `components/`）和 TanStack Query + MSW + es-toolkit（`src/pages/users/`，按 Vue 分层写，有 depcheck 和测试），`.claude/launch.json` 里有启动配置
configs/ts-config/  # 共享 tsconfig（strict + noUncheckedIndexedAccess），base / node / react-app / react-library / vue-app / vue-library
configs/eslint-config/  # 共享 lint 规则（ESLint 配置，规则以它为准）
configs/lefthook-config/ # 共享 Git hooks 配置（lefthook），根目录 lefthook.yml 通过 extends 引用
configs/stylelint-config/ # 共享样式检查（stylelint），继承官方 recommended 系列
configs/depcruise-config/ # 共享依赖检查（分层方向 + 禁止循环 + 依赖卫生），按框架（vue / react）提供预设
configs/vite-config/ # 共享 Vite 约定：插件 conventions()（含 Vitest 默认值 testing），只补缺省值、违反约定直接报错
packages/tailwind-utilities/ # Tailwind CSS v4 工具类（纯 CSS，@utility 定义，不构建），目前有热区 hit-x/y-*
packages/frame/      # @ruleo/frame：逐帧执行的调度器（运行时包，使用方放 dependencies），接口和 Motion 的 frame 一致
packages/templates/  # @ruleo/templates：模板仓库的读取和组合（拉取、按层组合、写入、记下来源），ruleo 的 create 和 generate 共用（模板不在本仓库）
packages/create/     # @ruleo/create：`pnpm create @ruleo`，只把参数转给 `ruleo create`
packages/cli/         # @ruleo/cli：命令 `ruleo`，常用的检查和说明收进一个命令，内置功能和团队命令都是插件（现有 `check`、`info`、`turbo-discover`、`run`、`deps`、`i18n`、`create`、`upgrade-template`、`generate`、`ai`、`self-update`、`completion` 和 `bug`，后面的阶段见 `docs/cli/roadmap.md`）
docs/                # 文档站（VitePress）：guide/ 指南、reference/ 参考、design/ 设计（design/decisions/ 记录架构选型原因）、contributing/ 贡献
.oxlintrc.json       # oxlint 配置：extends configs/eslint-config/oxlintrc.json，只补 env / ignorePatterns
knip.config.ts       # Knip 配置：只写插件识别不到的入口和忽略，每条写原因
```

`playground/` 里的应用只用来试用和验证共享包、模板，不是要交付的产品，按框架分 `vue/`、`react/`。`configs/` 只放配置预设（使用方在配置文件里引用，包名 `@ruleo/xxx-config`）；命令行工具和进产物的运行时包放 `packages/`。目录名和包名去掉 `@ruleo/` 后相同。为什么见 `docs/design/decisions/monorepo.md` 的修订。

## Lint：ESLint 为主，oxlint 为辅

- 规则在 `configs/eslint-config/src/` 中定义（默认规则集：js / typescript strict / unicorn / import / jsdoc / perfectionist / react / vue / vuejs-accessibility），ESLint 按它执行，**改规则只改这里**
- `src/` 的结构：`configs/` 放通用规则（每组一个文件，`project.ts` / `disables.ts` 是本项目约定和按文件类型放宽，排在最后），`frameworks/` 放按开关启用的 `react.ts` / `vue.ts`；第一层是入口 `index.ts` 和各处共用的 `types.ts`、`globs.ts`、`modules.ts`、`oxlint.ts`；`generated/` 放脚本生成的文件（`rule-options.d.ts`），不要手改，本包的 ESLint 忽略整个目录
- 外部模块（插件、预设）统一在 `src/modules.ts` 中引入并用 `@see` 注明源码地址，`src/` 其他文件从 `./modules.ts` 引用（本包 `eslint.config.ts` 的 `no-restricted-imports` 会拦下直接引用）。新增插件时在这里加一条
- oxlint 规则写在 `configs/eslint-config/oxlintrc.json`（手写，随包发布，create-vue 模板的做法）：只开启各插件的 `correctness` 分类，让 oxlint 先跑一批规则。没有生成脚本，改规则后不需要同步
- 使用方（包括本仓库根目录）的 `.oxlintrc.json` 用 `extends` 引用它（使用方写 `./node_modules/@ruleo/eslint-config/oxlintrc.json`），自己只写 `env` 和 `ignorePatterns`（oxlint 的 extends 不继承这两项）
- `defineConfig` 从 `tsconfigRootDir` 逐级向上找最近的 `.oxlintrc.json`（与 oxlint 找配置的方式一致），由 `eslint-plugin-oxlint` 读取并关闭 oxlint 已经在跑的规则，**每条规则只由一个工具执行**；找不到时报错。不要在包里写死使用方的路径，包内文件一律相对包自身定位（`OXLINT_CONFIG_PATH`）
- `oxlintrc.json` 里的 `"off"` 都是为了和 ESLint 配置保持一致，什么时候需要加：
  - 某条规则在 ESLint 配置里的选项或级别和 oxlint 默认值不同，或 ESLint 配置对某类文件关闭了它 → 设为 `"off"`，交给 ESLint。`coverage.test.ts` 失败时会列出是哪几条
  - oxlint 额外带来的规则（ESLint 配置里没有的，如 `oxc/*`）有误报 → 设为 `"off"`
  - 在 override 里关闭 typescript-eslint / react-hooks 的规则时，用 ESLint 一侧的名字（`@typescript-eslint/xxx`、`react-hooks/xxx`），否则 `eslint-plugin-oxlint` 不会在 ESLint 里保留它
- 少数不属于 correctness 的规则也显式交给了 oxlint（`unicorn/prefer-ternary`、`@typescript-eslint/consistent-type-imports`），原因写在 `oxlintrc.json` 的注释里；带选项的要和 ESLint 配置一致
- vitest 插件没有交给 oxlint：它的 correctness 规则比我们选用的多得多，测试相关规则全部由 ESLint 执行
- 升级 `oxlint` / `eslint-plugin-oxlint` 可能改变 correctness 包含的规则，两者要一起升级，升级后看规则快照的 diff
- 每个包的 `lint` = `oxlint`（快，先跑）`&&` `eslint`（跑其余全部规则）
  - ESLint 开了缓存（`node_modules/.cache/eslint/`，按文件内容判断），规则的配置（开关、级别、选项）变化时缓存会自动失效；**只改了规则的实现**（如 `src/rules/` 里自定义规则的报错文字、判断逻辑）时缓存不会失效，会继续给出旧结果，要删掉各包的 `node_modules/.cache/eslint/` 再跑。规则读到的其他文件（`ruleo/router-view-in-parent-route` 看的页面目录结构、Tailwind 入口和它引入的 CSS）由 `defineConfig` 算成摘要写进 `settings`（`src/cache-digest.ts`），这些文件一变配置 hash 跟着变、缓存失效；新写要读其他文件的规则时照这个做法
  - `lint` 只检查不修改文件，修复用 `lint:fix`（`pnpm verify` 不能改动代码）
- 插件保留社区通用前缀（`@typescript-eslint/`、`unicorn/`、`import/`、`react-hooks/`、`vue/`），不做重命名；`import/` 实际由 eslint-plugin-import-x 提供
- 每个包的 `eslint.config.ts` 必须传 `tsconfigRootDir: import.meta.dirname`（必填）：编辑器的 ESLint 扩展在同一进程加载多个包的配置，不传时 typescript-eslint 会推断出多个候选目录而报 `No tsconfigRootDir was set` 解析错误（CLI 每个包单独一个进程，复现不了）
- 本包自己写的规则在 `src/rules/`，由 `src/rules/index.ts` 注册成 `ruleo/` 前缀的插件（与 stylelint 的自定义规则一致）；每条规则配 `test/` 下的单元测试和 `fixtures/` 样例。`ruleo/router-view-in-parent-route`（`vue: true` 时对 `src/{pages,views}/` 下的 `.vue` 开启）要看文件系统里有没有同名目录，样例按真实目录结构放在 `fixtures/src/pages/`
- Tailwind 项目传 `tailwind: { entryPoint: 'src/style.css' }`（相对 `tsconfigRootDir`，文件不存在直接报错）：开启 better-tailwindcss 的 `no-unknown-classes`（用 `ignore` 正则**只查本仓库提供的 `hit-*` 和 `bg-i18n-*`**：查全部类名会误报 Vue `<style>` 里定义的类，见决策的修订）/ `no-concatenated-classes` / `no-duplicate-classes` / `no-deprecated-classes`（v3 旧类名）/ `enforce-canonical-classes`（规范写法，可自动修复）/ `no-unnecessary-whitespace`（清掉合并类名后留下的空格）/ `enforce-consistent-class-order`（类名排序，和官方 Prettier 插件同一个顺序；不装 Prettier 插件，原因见决策的修订）和 `ruleo/no-hit-area-after`。`no-unknown-classes` 包了一层（`src/rules/unknown-class-message.ts`），热区和多语言图片类名的报错换成具体的中文提示；它依赖插件报错里的 `data.className`，升级插件后 `unknown-class-message.test.ts` 失败就是格式变了（`src/frameworks/tailwind.ts`）。不开 `no-conflicting-classes`：它把 `hit-x-* hit-y-*` 误报成冲突。`tailwindcss` 是可选 peer。插件设置里必须传 `cwd: tsconfigRootDir`：插件默认从 ESLint 的运行目录找 tailwindcss，从仓库根目录跑（Git hooks）时找不到，所有规则只打警告就关掉（`test/tailwind-cwd.test.ts` 守着）。哪些类名要检查由 `src/rules/class-names.ts` 的 `isHitAreaClass` / `isI18nImageClass` / `NOT_CHECKED` 统一判断（项目自己的 `hit-count` 不算）。测试用的入口是 `test/fixtures/tailwind.css`（引入了模拟生成结果的 `fixtures/tailwind/i18n-images.css`）
- `tanstackQuery: true` 开启 `@tanstack/eslint-plugin-query` 的 recommended（`src/frameworks/query.ts`），关掉了要类型信息的 `no-void-query-fn`；插件只看 import 的模块名，本包不依赖 TanStack Query，样例里用到的第三方模块在 `test/fixtures/modules.d.ts` 里声明类型
- 工具函数库统一用 es-toolkit：`src/configs/project.ts` 的 `no-restricted-imports` 默认拦下 lodash / lodash-es / underscore / ramda 和 `es-toolkit/compat`。动态导入 `import('lodash')` 由 `no-restricted-syntax` 拦（`RESTRICTED_DYNAMIC_IMPORTS`，两处范围要一致）。为什么见 `docs/design/decisions/data-libraries.md`
- 框架按包开启：React 项目 `defineConfig({ tsconfigRootDir: import.meta.dirname, react: true })`，Vue 项目同理传 `vue: true`
  - oxlint 只检查 `.vue` 的 `<script>` 部分，`<template>` 规则只能由 ESLint 执行
  - `.vue` 的解析由 Vue 官方的 `@vue/eslint-config-typescript` 处理（create-vue 同款），`<script>` 必须写 `lang="ts"`（`vue/block-lang`）；允许 `export default`，但 `vue/component-api-style` 要求 `<script setup>` / Composition API
  - `defineConfigWithVueTs` 只包住 Vue 自己的配置（见 `src/frameworks/vue.ts`），不要包整份配置：它会把 `consistent-type-imports` 视为类型感知规则，对所有 `.ts` 开启 projectService，lint 变慢且不在 tsconfig 中的文件会解析失败
  - `vue: true` 同时开启 eslint-plugin-vuejs-accessibility 的 recommended（`src/frameworks/vue.ts` 的 `a11y()`，只取规则，不用它 flat 配置里的全局变量和解析器）；`form-control-has-label` 包了一层（`src/rules/implicit-text-input.ts`），没写 `type` 的 `<input>` 也检查；调整的规则写在 `a11y()` 里并注明原因（放在 `configs/project.ts` 会在没开 `vue` 时找不到插件）。React 的无障碍规则等 eslint-plugin-jsx-a11y 支持 ESLint 10（`docs/todo.md`）
  - 注意：oxlint 配置是全仓库共用的，oxlint 侧的 React 规则作用于所有 `.tsx`、Vue 规则作用于所有 `.vue`，不受各包的 `react` / `vue` 开关影响
- 格式化由 Prettier 负责，lint 中不含格式类规则
- 编辑器：`.vscode/` 推荐了 oxc、ESLint、Prettier、Vue、Vitest 扩展，保存时格式化并应用自动修复，使用项目固定的 TypeScript 版本

### lint 配置的测试（`configs/eslint-config/test/`，随 `pnpm verify` 运行）

| 层       | 文件                                  | 检查什么                                                                                          |
| -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1 样例   | `expectations.test.ts` + `fixtures/`  | 真实运行 oxlint + ESLint，每个 `// expect: 规则名` 标记（作用于下一行）恰好报一次，且没有多余报错 |
| 2 一致性 | `coverage.test.ts`                    | 每类文件：规则不重复、不丢失，oxlint 执行的规则与 ESLint 配置不冲突（级别、选项、是否关闭）       |
| 3 快照   | `snapshot.test.ts` + `__snapshots__/` | 每类文件每条规则由谁执行、级别、选项                                                              |

- `defineConfig` 里手写的 `rules` 有类型提示：类型在 `src/generated/rule-options.d.ts`，由 `scripts/typegen.ts`（eslint-typegen）从本包加载的插件生成，不要手改。**升级或新增插件后**跑 `pnpm --filter @ruleo/eslint-config typegen`，否则 `typegen.test.ts` 失败。不要在设置了 `NODE_PATH` 的环境里直接运行脚本（脚本会拒绝）：eslint-plugin-vue 会经 NODE_PATH 找到 `@stylistic`，生成结果随之变化；格式类规则不生成类型
- 改了规则或升级插件后快照变化是预期的：先看 diff 确认变化合理，再 `pnpm --filter @ruleo/eslint-config test -u` 更新
- 新增文件类型的放宽规则（如新的 glob）时，在 `test/helpers.ts` 的 `REPRESENTATIVE_FILES` 里加一个代表文件
- 新增关键规则时，在 `fixtures/` 里加一个违规样例和 `// expect:` 标记；没有标记的样例文件应当零报错
- 文档站「Lint 规则」页（`docs/reference/eslint/rules.md`）的数据在构建时由 `docs/.vitepress/loaders/rules.data.ts` 生成，没有手写的规则列表：
  - 规则列表由 `test/rule-catalog.ts` 从规则配置计算（与快照共用 `effectiveRulesForFile`）。`rule-catalog.test.ts` 为配置中每个 `files` glob 造样例路径，保证 `REPRESENTATIVE_FILES` 覆盖了每种规则设置；失败时按提示补代表文件
  - 规则说明的中文翻译在 `test/rule-descriptions.zh.json`（记录翻译时的英文原文）。**新增规则或升级插件后**，若 `rule-catalog.test.ts` 报缺少或过期的中文说明，按报错里给出的英文原文补译或更新；插件没写英文说明的规则（`vuejs-accessibility/*`）由 ESLint 执行时也要有中文说明，条目里不写 `en`
  - 规则的正反例来自 `fixtures/examples/<id>/`：`bad*` 反例带 `// expect:` 标记，`good*` 正例零报错，并在 `test/rule-examples.ts` 的 `RULE_EXAMPLES` 中登记标题、分类和原因
- oxlint 与 ESLint 的规则名换算：生产上由 eslint-plugin-oxlint 完成；`src/rule-identity.ts` 是测试用的独立对照实现（如 `react/rules-of-hooks` → `react-hooks/rules-of-hooks`），外加生产在用的等价规则表（oxlint 的 react 规则 ↔ @eslint-react 里查同一个问题的规则）。oxlint 新支持某个插件、规则名写法又不同时，`coverage.test.ts` 会失败，按提示在这里补

## 未使用代码（Knip）

- 根目录 `knip.config.ts` 覆盖所有工作区，turbo 根任务 `//#knip`（不缓存）进 `pnpm verify`，不进 pre-commit；模板用 `knip` 层，暂不做共享配置包。为什么见 `docs/design/decisions/knip.md`
- 报出来的先确认真的没人用（文档站 `.md` 的 `<script setup>` 已经接进 Knip，命令行参数里的路径、动态拼出的路径它看不到），没人用就删掉；只在同一文件里用到的导出去掉 `export`，不开 `ignoreExportsUsedInFile`
- `knip.config.*` / `knip.json` / `.knip.json` 在 lefthook 的 `risky-paths` 里：agent 改它要用户确认
- 只有 Knip 确实识别不到的引用（插件运行时补的配置、lefthook 的 `extends`、测试里按路径调用的工具）才在配置里加入口或忽略，每条写原因；多余的忽略 Knip 会在 Configuration hints 里提示删掉
- 要发布的包，`exports` / `bin` 指向的入口的导出算公开 API，不报未使用
- Knip 会误判的写法，改写法绕开而不是加忽略：`new URL('…/node_modules/.bin/xxx', import.meta.url)` 会被当成依赖（改成 `path.join`）、注释里写出的三斜线指令原文会被当成依赖、`import.meta.resolve` 的参数不是字面量时看不出用了哪个包（包一层函数也不行）

## 样式检查（`configs/stylelint-config/`）

- 基础规则直接继承官方 `stylelint-config-recommended` / `-scss` / `-vue/scss` / `stylelint-config-html`，按扩展名指定语法（`.css` 标准、`.scss` postcss-scss、`.vue` / HTML 类 postcss-html）；不含格式规则
- 外部模块统一在 `src/modules.ts` 里从本包位置解析成绝对路径（使用方用 pnpm 时写包名找不到），新增预设或插件时在这里加
- `defineConfig` 只接受一个选项对象，字段沿用 stylelint 原生的 `rules` / `overrides` / `ignoreFiles` / `extends` / `plugins`：`defineConfig({ ignoreFiles: [...], rules: { 'xxx': null } })`。**与 ESLint 的 `defineConfig(options, ...userConfigs)` 不同是有意的**，不要对齐，原因见 `docs/design/decisions/stylelint.md`
- 自定义规则 `ruleo/media-prefers-reduced-motion` 在 `src/rules/`，默认开启、级别是警告；改行为时先在 `test/media-prefers-reduced-motion.test.ts` 加用例
- 对官方规则的调整写在 `src/configs/project.ts`。**自动修复不能改变样式的行为**（提交时 hooks 带 `--fix` 运行，结果不经过人看）：修复会改变兼容性或表现的规则加 `disableFix`，并在 `test/autofix.test.ts` 加用例。已知例外（用户确认接受）：属性顺序的修复会把写在简写前面的单边属性挪到后面；成对属性（物理 / 逻辑、旧名 / 新名）的新写法写在兼容写法前面时，排序修复会改变生效的值；减弱动态效果的修复会补上 `@media` 块
- Tailwind 的 `@` 规则和函数在 `src/configs/tailwind.ts` 里放行，不设开关；它把几条核心规则写在顶层，再在 `.scss` / `.vue` 的 `overrides` 里关回去（SCSS 预设本来关着它们）。改列表后在 `test/fixtures/tailwind.css` / `tailwind.scss` 补写法
- 测试：`fixtures/` 样例（`expect: 规则名` 标记下一行）、`__snapshots__/rules.*.txt` 规则快照（看过 diff 再 `-u`）、`package.test.ts` 打包后真实安装运行；新增按文件类型区分的设置时在 `test/helpers.ts` 的 `REPRESENTATIVE_FILES` 加代表文件
- 文档在文档站的「样式检查」（指南 `docs/guide/stylelint/`、参考 `docs/reference/stylelint/`，给人看的，例子里的命令输出都是实际运行得到的），包里的 README 只是速查。改了规则或选项，同步更新对应页面（自定义规则在 `docs/reference/stylelint/reduced-motion.md`）

## playground/react 分层规则

依赖只能从上往下，由 `playground/react/.dependency-cruiser.ts` 引用 `@ruleo/depcruise-config`（`framework: 'react'`）强制检查，类型引用（`import type`）也算：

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

`playground/react` 目前只是一个 Hello World（`src/App.tsx`），用来调试模板；新增功能时按上表建对应目录。

### 依赖检查的共享包（`configs/depcruise-config/`）

- 每个框架一套预设，`defineConfig({ framework })` 全开；`rules` 按规则名调整：写级别字符串（`'off'` / `'warn'` …），或写对象 `{ severity?, exclude?: { from?, to? } }`，`exclude` 的正则追加到内置规则的 `pathNot` 后面（`src/rule-settings.ts`）；规则名写错、正则写错都会报错。`no-vue-in-logic-layers` / `no-jsx-in-logic-layers` 只看文件放在哪（`logicFileRule`，用 `module` 而不是 `to`），例外只能写 `exclude.to`。改规则的匹配条件本身才在 `forbidden` 里写同名规则整条替换；存量违规用 dependency-cruiser 的 baseline（`--ignore-known`）
- `src/frameworks/` 每个框架一个文件：分层（层、目录、禁止的依赖、报错文字）+ 框架特有的规则 + 选用哪些通用规则；`src/rules/` 放与框架无关的规则（`layers.ts` 把分层定义转成规则、`circular.ts`、`hygiene.ts` 依赖卫生）；共用的路径正则在 `src/patterns.ts`，解析选项在 `src/options.ts`
- Vue 预设：分层 `router → views → components → composables → stores → api → types / utils`（`views/`、`pages/` 都算页面层，`composables/`、`hooks/` 都算逻辑层，Pinia store 可以调用 api）+ 依赖卫生 + Vue 特有约束；页面目录按约定式路由（vue-router 5 内置，原 unplugin-vue-router）组织：不在 `components/` 里的 `.vue` 都是页面，只能被路由表引用（`views-only-in-router`），`no-unused-files` 也把它们当入口
- React 预设（面向 Vite + React Router + TanStack Query + zustand 的单页应用）：分层 `router → pages → components → hooks → api / stores → types / utils`（`services/`、`store/`、`lib/` 分别算 api、stores、utils 层；zustand store 不能调 api）+ 依赖卫生 + React 特有约束（页面之间不互相引用、api / stores / types / utils 不碰 JSX 文件但 hooks 可以是 .tsx、请求库只在 api 层）
- 两个预设都有、只是参数不同的规则写成 `src/rules/` 下的构造函数（`pages.ts`、`http-client.ts`、`query.ts`），由各预设传入目录名和报错文字
- `httpPackage` 选项（请求层是本地 workspace 包时写它的目录，模板写 `'packages/http'`）：请求库只能在包里用、应用里只有 api 层能引用包（`http-package-only-in-api`）。workspace 包经符号链接解析到包的真实目录，不在 `node_modules` 下，规则按目录匹配。没写选项时预设不生成这条规则，但名字照样存在：`ruleNames()` 打开所有选项列出全部规则名，`defineConfig` 用它校验 `rules` 里的规则名（`applyRuleSettings` 的 `knownNames`）。新增要写选项才有的规则时照这个做法。为什么见 `docs/design/decisions/http-layer.md`
- `src/mocks/`（MSW）不属于任何一层，规则在 `src/rules/mocks.ts`（两个预设都有）：业务代码不能引用它（入口文件和测试除外）、msw 只在这里和测试里用、它只能引用 api / types / utils；`not-to-dev-dep` 和 `no-unused-files` 内置放过它
- 解析条件（`src/options.ts` 的 `conditionNames`）带 `types`：msw 的 `msw/browser` 写了 `"node": null`，去掉 `types` 会解析不到
- 测试文件不是被排除，而是 `doNotFollow`：留在依赖图里（`not-to-test` 才能发现业务代码引用测试文件），但不看它们自己的依赖
- 每条规则的 `comment` 就是报错，要写明「应该怎么改」
- `describeConfig(defineConfig 的返回值)` 把配置讲成数据（预设、源码目录、每层的目录 / 放什么 / 可以引用谁、分层以外的目录约定），`pnpm ruleo info` 靠它拿分层表，给的是生效的配置（`src/describe.ts`）。它读预设里的三样东西，改预设时一起维护：每层的 `description`（和 `docs/reference/depcheck/` 预设页分层表的「放什么」一列保持一致）、`rules`（算出可以引用谁）、`conventions`（每条写明由哪些规则检查，两个预设都有的在 `src/conventions.ts`）。`test/describe.test.ts` 的 `TABLES` 是独立手写的期望表，改分层时和 `layers.test.ts` 的一起改
- `rules` 选项的规则名类型从预设推导（`src/rule-names.ts`）：新规则用 `src/rules/define.ts` 的 `defineRules` 定义，预设写成 `as const satisfies FrameworkPreset`，否则规则名退化成 `string`；改规则时同步更新 `test/rule-names.test.ts` 里独立手写的规则名清单
- 测试（`test/`）真实运行 depcruise：`layers.test.ts` 的 `EXPECTATIONS` 是**独立手写**的期望依赖表，改分层时两边都要改；新增框架时在这里加一份。新规则至少一个「拦下」和一个「放行」用例，规则里每个例外（`pathNot` 等）都要有用例，去掉例外时测试应当失败
- 为什么不用 ESLint 规则做分层，见 `docs/design/decisions/depcheck.md`
- 文档在文档站的「依赖检查」（指南 `docs/guide/depcheck/`、参考 `docs/reference/depcheck/`，给人看的：每条规则讲为什么、怎么改，例子里的命令输出都是实际运行得到的），包里的 README 只是速查。改了规则或选项，同步更新 `docs/reference/depcheck/vue.md`（或 `react.md`、`common.md`）和 `docs/guide/depcheck/customize.md`

## Vite 共享配置（`configs/vite-config/`）

- 做成插件而不是包装：使用方用 Vite 原生的 `defineConfig`，写 `plugins: [react(), conventions()]`；Vitest 的默认值是 `conventions` 的 `testing` 选项（默认开启），`test` 字段的类型由使用方在 `vite.config.ts` 第一行写 `/// <reference types="vitest/config" />`，测试配置不另建 `vitest.config.ts`。为什么见 `docs/design/decisions/vite-config.md`
- 每个插件一个目录 `src/features/<插件>/`：`index.ts` 是插件本体，只放生命周期 hooks，其余工具函数拆到同目录的文件里；插件自己的内容（子选项类型、默认值、校验）都放在自己目录里，外部只引用 `index.ts` 并传参数。跨插件共用的只有 `src/shared/`（`ConventionsError`、`missingDefaults`、生成文件的工具）；`src/index.ts` 只按选项组合插件
- **只补缺省值**：`config` 钩子只返回用户没写过的字段（`src/shared/defaults.ts` 的 `missingDefaults`），用户写的原生字段一律生效；`user-wins.test.ts` 守着这一点
- 开关只来自 `conventions()` 的选项（`false` / `true` / 选项对象），不读环境变量；选项名写错直接报错（`src/options.ts`）。新增选项时同时改 `ENABLED_BY_DEFAULT`、`types.ts` 和 `docs/reference/vite/conventions.md`
- 第三方插件放 `dependencies`、经 `loadThirdParty` 动态 import，并记录插件名供重复插件检查（例外：`fileRoutes` 的 vue-router 是可选 peer，插件和运行时必须是同一份；它不读 Vite 的 `root`，测试里要通过选项传临时项目的 `root`，否则类型文件会写进本包）；不要改写插件自己的 `apply`（如 plugin-legacy 在 dev 时也要定义 `import.meta.env.LEGACY`）；`vite` / `vitest` 是 peer
- 报错用 `ConventionsError`，第一行是一句完整的修改方法
- 路径别名只在 tsconfig 的 `paths` 写（Vite 8 原生 `resolve.tsconfigPaths`），`vite.config.ts` 里写重复的 `resolve.alias` 会报错
- 生成文件共用的工具在 `src/shared/files.ts`（`writeGeneratedFile` 只在内容变化时写、写失败报 `ConventionsError`，`compareStrings` 按码点排序，`toPosix`），新功能生成文件时用它们
- `env` 是本包自己的实现（`src/features/environment/`），生成的 `src/environment.d.ts` 打开 Vite 的 `strictImportMetaEnv`（变量名写错时类型检查报错），带 `// prettier-ignore`，必须能直接通过 lint 和 depcheck：改打印逻辑后在 `playground/react` 放几个 `.env` 实际生成一次再检查。属性名照 `.env` 里的变量名和 JSON 键名原样写、注释照抄，文件第二行自带 `/* eslint 规则: "off" */` 关掉查它们的两条规则（不能写成 `eslint-disable`：没有可拦的报错时它自己会被报成多余的禁用注释；第一行必须还是 `HEADER`，旧文件靠它认）；`@ruleo/eslint-config` 另外对所有 `.d.ts` 不查属性名的格式（`src/configs/disables.ts`），实际生成的样例在它的 `test/fixtures/src/environment.d.ts`，改了模板要重新生成一份。类型按 `loadEnv` 的顺序合并 `.env` / `.env.<mode>` 并用 dotenv-expand 展开 `${VAR}`，但不读 `process.env` 和 `*.local`（生成文件要提交，不能随机器变）。Vitest 会把 define 挪进 `process.env`（值变成字符串），所以 Vitest 下由 `src/features/environment/vitest.ts` 的 post transform 把 `import.meta.env.X` 换成字面量；它依赖 Vitest 改写后的代码形状，升级 Vitest 后端到端用例失败就是形状变了
- `i18nImages`（`src/features/i18n-images/`）：扫描 `src/assets/i18n/<语言>/`，生成要提交的 `src/i18n-images.css`（`:root:lang()` 切换的 CSS 变量 + 每张图一个 `@utility bg-i18n-<名字>`）和 `src/i18n-images.ts`（类型化的 `i18nImage(名字, 语言)`）。dev 启动和 build 时各扫描一次，dev 运行中经 `server.watcher` 监听图片目录、有改动就重新生成（50ms 合并，出错时打印并推到浏览器错误浮层，不让 dev 退出）；`defaultLang` 默认 `zh`（没写和写了要区分：明确写了而目录不存在时才报错）；默认语言缺图报错，其他语言缺图警告并回退。生成的 TS 每条语句带 `// prettier-ignore`，`<img>` 的地址用 `import.meta.glob(…, { query: '?url' })` 取（`new URL(…, import.meta.url)` 在 SSR 里是 `file://`，逐个 `import` 会受排序规则影响）；图片删光后旧生成文件还在时报错，语言目录只差大小写时报错。改生成逻辑后在 `playground/vue` 跑一次 lint。为什么见 `docs/design/decisions/i18n-images.md`
- 只在跑测试时才做的检查放进 Vitest 的 `configureVitest` 钩子，不要用 `mode === 'test'` 判断（`vite build --mode test` 也是这个 mode）
- 打包后的类型声明里不能引用 `vitest`（可选 peer，没装的项目类型检查会失败，`package.test.ts` 守着）：源码里不写引用 vitest 的三斜线指令，导出的类型里不用 Vitest 的类型；注释里也不写三斜线指令的原文，tsdown 打包类型声明时会把整段注释提到产物开头。`src/features/testing/index.ts` 从 `vitest/config` 引入具体类型（不能写 `import type {} from`，`lint:fix` 会删掉），只为本包自己的类型检查带上 `test` 字段和 `configureVitest` 钩子的扩充
- 文档在文档站的「构建配置」（指南 `docs/guide/vite/`、参考 `docs/reference/vite/`，给人看的：每个约定讲为什么、怎么调整，例子里的输出都是实际运行得到的），包里的 README 只是速查。改了选项、默认值或报错文字，同步更新 `docs/reference/vite/conventions.md`、`docs/guide/vite/fixing.md`
- 测试在临时项目里真实运行 Vite / Vitest；`resolved.test.ts` 快照记录每种开关组合的插件列表，变化时先看 diff 再 `pnpm --filter @ruleo/vite-config test -u`

## Tailwind 工具类（`packages/tailwind-utilities/`）

- 只有 CSS：`src/index.css` 按功能引入 `src/*.css`，用 v4 的 `@utility` 定义；`exports` 直接指向 `src/index.css`，不构建。为什么见 `docs/design/decisions/tailwind-utilities.md`
- 命名跟着 Tailwind 原生走（`hit-x-2` 对应 `px-2`，数值用 `--value(number)` 乘 `--spacing`，任意值用 `--value([length])`）；工具类需要的前提自己补上，但写在 `:where(&)` 里、优先级为 0，用户写的原生类总能覆盖（如热区补 `position: relative`），不要求使用方多写配套的类
- 测试经过 `optimize`（Lightning CSS）再检查，和使用方构建结果一致；每个工具类都要有「不生成任何 CSS」的用例（Tailwind 对认不出的写法静默忽略）。点击、层叠这类行为要在浏览器里实测
- 改了工具类，同步更新 `docs/reference/tailwind/`、`docs/guide/tailwind.md`（含给 agent 的说明段落）和包里的 README

## 逐帧执行（`packages/frame/`）

- 自己实现而不是用 Motion 的 frame，原因和对照表见 `docs/design/decisions/frame.md`：接口只实现 Motion 文档里公开的部分，名字和行为跟着 Motion；不同之处（抛错不停循环、每次现取 rAF 让假计时器能接管、取消对这一帧生效、全部取消后撤回申请）写在 `src/loop.ts` 开头，`test/motion.test.ts` 两边对照
- 仓库里的应用直接引用源码：`src/` 里的相对导入不带 `.ts` 后缀；不要在模块顶层存下 `requestAnimationFrame`
- `@ruleo/eslint-config` 默认禁止直接调 `requestAnimationFrame` / `cancelAnimationFrame`（`src/configs/project.ts`），本包只对 `src/loop.ts` 关掉；文档站首页的 canvas 动画在文件里写了 `eslint-disable` 和原因
- 维护说明在 `docs/contributing/frame.md`，用法在 `docs/reference/frame.md`

## turbo 配置的发现程序（`packages/cli/src/plugins/turbo-discover/`）

- `@ruleo/cli` 的内置插件，命令 `pnpm ruleo turbo-discover`，同一套判断也作为子命令 `check turbo` 加进 `check`（原来的 `@ruleo/turbo-discover` 包已经删除）
- `turbo-discover` 按命令判断每个脚本的类别（检查 / 构建 / 常驻 / 有副作用 / 看不出来 / 不归 turbo 管），再和 `turbo run --dry=json` 给出的实际配置对照。**不生成 turbo.json**，只给建议和可复制的改法，原因见 `docs/design/decisions/turbo-discover.md`
- 数据都从 turbo 拿（`turbo query`、`--dry=json`），不要自己解析 turbo.json
- 「需要人判断」的脚本，判断后写进它所在包 package.json 的 `turboDiscover.scripts`（如 `configs/eslint-config` 的 `typegen: "side-effect"`）；不认识的工具写 `turboDiscover.tools`。值可以写成对象带上 `reason`（`{ "category": "side-effect", "reason": "…" }`），review 时看得到理由
- `--check` 只在「配置可疑」时失败，已接进 `pnpm verify`（根目录任务 `//#turbo:check`，不缓存）
- `--patch`（`patch.ts`）只放确定的改法：在原文上改（jsonc-parser 只用来找位置，文字自己拼，它自带的格式化会把无关的行一起重排），diff 由 `git diff --no-index` 生成；`test/turbo-discover/patch.test.ts` 用 `git apply` 真实应用
- 新工具在 `tools.ts` 的 `TOOLS` 加一条，并在 `packages/cli/test/turbo-discover/tools.test.ts` 加用例；端到端测试在临时仓库里真实运行 turbo 和 tsc（`test/helpers.ts` 的 `workspace`）
- 报错用 `DiscoverError`（继承插件 API 的 `UsageError`，带 `code`）：使用者自己能修的，内核原样输出
- 根目录取「从 cwd 往上最近的、没有 `extends` 的 turbo.json」，不取最外层（worktree 嵌在主仓库里）

## ruleo CLI（`packages/cli/`，命令 `ruleo`）

- 实施方案的阶段 0～2 已完成（内核、`turbo-discover`、`check`），阶段 3 做完了 `info`，阶段 4 的 `sync` 由 `ai` 取代并已完成，另外加了 `run` 和 `generate`；剩下的（`explain`、skill、插件 API 对外）还没做。文档都在文档站的「CLI」栏目（`docs/cli/`）：实施方案 `roadmap.md`，包结构、怎么加内置命令和测试的写法 `development.md`，插件 API `plugin-api.md` 和教程 `plugins.md`（改了 `src/api/`、`src/testing.ts` 要同步这两页），用法 `usage.md`、`reference.md`，安装、卸载和更新 `install.md`，新增命令要加进 `index.md` 的命令一览；为什么这样设计见 `docs/design/decisions/ruleo-cli.md` 的修订
- 命令叫 `ruleo`，`bin` 里另有简称 `ru`，指向同一个入口；文档和提示里不用它，只在安装页提一次。文档里一律写 `pnpm ruleo <命令>`；代码里的帮助、报错和提示用 `ruleoCommand()`（`src/index.ts` 导出，内核里从 `src/api/ruleo-command.ts` 引用）拼，不写死：只有全局安装时它是 `ruleo`（`test/ruleo-command.test.ts` 守着）。它只能在执行时调用，插件声明里的说明文字不写命令前缀
- 内置插件在 `src/plugins/<名字>/`，彼此不互相引用（本包 `eslint.config.ts` 按目录生成的规则守着，`test/boundaries.test.ts` 故意越界来确认规则会报）：一个插件要用另一个的功能时，由那个插件往命令里加子命令（`check turbo` 是 turbo-discover 插件加的）
- `check` 的内置子命令（`src/plugins/check/`）按脚本名调用各包的同名脚本（`script.ts`）：有 turbo.json 先问 turbo 会安排哪些包（`--dry=json`）再经 turbo 跑（吃缓存，按 `包名:脚本: ` 的前缀认出失败的包），没有 turbo 或 turbo 没安排的包逐包 `pnpm run`，**不能确认跑过的包不算通过**；monorepo 的根目录不算一个包，除非它是应用（没有 turbo、`dependencies` 用 `workspace:` 依赖了子包，和 lefthook 的 typecheck 同一条规则）或 turbo.json 声明了 `//#脚本名`。几条一个一个跑、不同时起。`i18n`、`lint:style`、`depcheck` 通过但有警告时标 `⚠` 并留下输出（按工具汇总里的警告数认，`WARNING_COUNT`）。现在只给出通过 / 失败、出错的包和工具的原始输出，解析成逐条 `Issue` 还没做
- `check --changed` 的范围由内核服务 `workspace.affected()` 算（`src/core/services/affected.ts`），几条子命令共用一份：改动 = 当前分支从主分支（origin/HEAD，其次 main、master）分叉后的提交 + 未提交的改动 + 未跟踪的文件；影响到的包 = 改动所在的包 + 依赖它们的包；不属于任何子包的文件改了算所有包受影响，只有 `*.md` 例外。改规则时先改 `test/affected.test.ts`
- 内核服务抛的 `CliError` 经插件的 `run` 原样往外传（`core/run/invoke.ts`），不算插件出错
- 要把终端交给子进程时用上下文的 `foreground(命令, 参数, { cwd })`，不要自己 `spawn` 再 `stdio: 'inherit'`：子进程运行期间进程外壳不理 SIGINT（由子进程收尾）、把 SIGTERM 转给它；要按子进程的退出码退出就返回 `Result.exitCode`（`multiple` 的命令里的子命令不能设）。上下文的 `terminal` 只在接着终端、且不是 CI 和 agent 时才有
- `run`（`src/plugins/run/`）在包目录里起 `pnpm run <脚本> [参数…]`，不用 `pnpm --filter`（会多出 `npm_config_recursive`，`INIT_CWD` 随起始目录变）；参数前**不能再加 `--`**：pnpm 10 会把 `--` 原样交给脚本。选择列表用 @clack/core 的 `AutocompletePrompt`（按键、搜索框、还原终端），画面由 `picker.ts` 的 `render` 自己画（按包分组），只在打开列表时动态加载（`test/process.test.ts` 的加载测试守着，`--help`、`--json` 不能加载它）；`options` 写成函数、返回手写打分排好的结果（core 在 `options` 是函数且没传 `filter` 时不再过滤），换了搜索词要排出新对象，光标才会回到最匹配的一个（理由见决策的修订 `#revision-run`）。脚本说明写在 `ruleo.config.ts` 的 `scriptInfo.common`（通用，脚本名 → 说明）和 `scriptInfo.packages.<包>`（覆盖通用的），由内核的 workspace 服务合并进 `WorkspacePackage.scriptInfo`（`src/core/services/workspace.ts`），`scriptInfo.packages` 里写了没有的包或脚本不报错，记进 `workspace.scriptInfoProblems()`，只由 `run` 打警告（别的命令都读 `packages()`，不能因为说明对不上就失败）；`foreground` 怎么起子进程、退出码怎么算由 `src/spawn.ts` 给出，`shell.ts` 和 `testing.ts` 共用：Windows 上照 cross-spawn 的做法经 `cmd.exe` 起 `.cmd`；搜索时说明排在名字的各种命中之后。搜索的期望在 `test/run/search.test.ts`，改打分时先跑它；伪终端的用例（`test/run/process.test.ts`）要 python3，没有时跳过
- `i18n`（`src/plugins/i18n/`）把命令名后面的参数原样转给项目里装的 x18n（`@x18n/cli`）：从 cwd 往上到仓库根目录找最近的 `node_modules/@x18n/cli`，用 `self.node` 执行它 `bin` 指向的入口、在 cwd 运行，退出码原样传出。**不自己实现 i18n 的检查，也不把 x18n 放进 `dependencies`**（版本由模板固定），预设和语言文件的位置写在模板的 `x18n.config.json`，不做配置包。检查是 `check i18n`，跑各包的 `i18n` 脚本（模板里写 `x18n check`）；turbo-discover 的 `TOOLS` 认得 `x18n` 和 `ruleo i18n`。为什么见决策的修订 `#revision-i18n`
- 原样转发靠命令声明的 `passthrough: true`：命令名后面不解析（`parse.ts` 的 `passThrough`），全部放进唯一的 variadic 位置参数，全局参数只认写在命令名前面的，写在前面的 `--json`、`--patch` 由内核拦下（`PASSTHROUGH_GLOBAL_FLAG`，ruleo 的输出套不住别的工具的输出）；turbo-discover 按被转发的工具判断（`classify.ts` 的 `FORWARDERS`）；校验在 `registry/validate.ts` 的 `validatePassthrough`，补全只给文件，帮助里不列全局参数。新增转发别的工具的命令照这个写
- `deps`（`src/plugins/deps/`，list / update / catalog，`default: 'list'`）：查版本交给 pnpm（`pnpm.ts`），**写文件不用 `pnpm update`**：它会清掉 `pnpm-workspace.yaml` 的注释。改动都在原文上做（`files.ts`、`workspace-file.ts`，yaml / jsonc-parser 只用来找位置），再 `pnpm install`，失败全部还原。冲突判断是纯函数（`conflicts.ts`），改之前先在 `test/deps/conflicts.test.ts` 加用例；端到端用例用假的 pnpm（`test/deps/helpers.ts`），不联网，改了 pnpm 的参数要在临时 monorepo 里用真的跑一次。`--json` 的字段在 `types.ts`，改了同步 `docs/cli/reference.md#deps`。为什么见决策的修订 `#revision-deps`
- `generate`（`src/plugins/generate/`）是带子命令的命令（list / new，`default: 'list'`；每条的 `run` 在同名文件里，拉取模板仓库、合进名字规则的共用部分在 `repository.ts`），读模板仓库（和 `create` 同一个）的 `generators.json`，**只新建文件**：有一个冲突就一个都不写，所以「看磁盘上有什么」和「写文件」分成两步，新增会让写入中途失败的情况时，在 `disk.ts` 的 `planFile` 里提前算成冲突。不执行模板仓库里的代码，占位符只做替换。名字规则分三层（安全规则写死、模板的 `pattern`、`ruleo.config.ts` 的 `generate.names` 只能收紧），都在 `nameProblem` 里查。大小写变换自己写（`case.ts`），不换成 es-toolkit：它会把 `i18n` 断成 `i-18-n`。拉取和列文件用 `@ruleo/templates` 导出的函数。没写 `--source` 时来源依次是 `ruleo.config.ts` 的 `generate`、项目根目录 `package.json` 的 `ruleo.template`（create 记下的）、默认仓库，每处的 ref 只配自己的地址（`@ruleo/templates` 的 `chooseSource`，create 也用它）。改了清单格式、变量、报错 code，同步 `docs/cli/reference.md#generators-json`
- `ai`（`src/plugins/ai/`）照 Tencent/teamai-cli 的模型，是带子命令的命令（声明在 `index.ts`，`default: 'status'`；每条的 `run` 在同名文件里，pull / status 共用 `synchronize.ts`，会写工具文件的都经过 `apply.ts`：`desired.ts` 算期望、`plan.ts` 和磁盘比较、`write-plan.ts` 写入，前两步不写文件）：团队仓库克隆到 `~/.ruleo/ai/`（按 `os.homedir()`，测试用 `vi.stubEnv('HOME', …)` 指到临时目录），`pull` 写进各工具的位置、`.git/info/exclude` 里 ruleo 的一段，`status` 不拉取只比较（有差别退出码 1）。`--json` 的字段在 `types.ts`，改了同步 `docs/cli/reference.md#ai`。和 teamai 不一样的地方、取舍写在决策的修订 `#revision-ai`、`#revision-ai-team`
  - **所有按工具区分的路径、格式、事件名只写在 `tools.ts` 的 `TOOLS`**，别处不按工具分支；新增工具在这里加一条，并在 `test/ai/ai.test.ts`、`hooks.test.ts` 加写到哪里的用例。hook 的位置和事件以官方文档为准，链接写在字段旁边
  - 归属靠账本（`state.json` 里每个文件、MCP 和 hook 条目的哈希）：磁盘上的和记下的一样才能覆盖或删除；账本里没有的同名文件和条目算别人的，内容相同也不认领。账本不记主人，由路径推出（`ledger.ts`）。改归属规则时先改 `test/ai/` 的用例；`config.json`、`state.json` 加字段时旧文件要照样能读。exclude 按项目分段（几个 worktree 共用一个文件），只动自己的那段
  - 会在使用者机器上执行的东西不能自己写进去：hook 和会自动执行的 skill 要 `approve` 过这个版本（哈希，agent 里一律拒绝），自动同步不写新增、改过的 stdio MCP 服务。放宽之前先和用户确认
  - skill 里哪些内容算会自动执行只在 `executions.ts` 里判断，宁可多认；改之前先查各工具的官方文档，在 `test/ai/executions.test.ts` 里「会」「不会」两边都加用例
  - Claude Code、Codex 的 hook 写在主检出里，几个 worktree 共用：改 hook 的合并逻辑时考虑别的范围的账本（`others`）
  - 自动同步的入口脚本在 `launcher.ts`（POSIX sh，改了用 dash 也跑一遍）：必须马上返回、退出码 0、没有输出；写进工具的命令是固定的一句，**不要改它**，一改 Codex 的使用者就要重新信任
  - 会写文件、会动团队仓库克隆的子命令用 `withLock` 包起来（`pull --dry-run` 要 reset 克隆，也拿锁）；`status`、`install` / `uninstall` 的 `--dry-run` 不拿锁、不改文件
  - 运行 git 只经过 `git.ts` 的 `git` / `gitBytes`：它去掉继承来的 `GIT_DIR` 等变量（在 git hook 里运行时指向使用者的项目，`reset --hard` 会打过去），并把报错里的密码去掉。被中断以后 git 的结果都不可信，写文件之前要 `signal.throwIfAborted()`。输出团队仓库地址时用 `redact`
  - 写文件用 `files.ts` 的 `writeFileSafely`（先写旁边再改名），不直接 `writeFile`：`~/.claude.json` 写坏一半就丢了使用者的全部设置
  - `push` 不碰 `team-repo/` 的工作区（pull 会 `reset --hard`），在临时 worktree 里做。改了 `renderRule` 的格式要同步 `restore.ts`；密钥只认格式明确的（`src/api/secrets.ts`，经 `src/index.ts` 导出的 `findSecrets`，内核记报错前脱敏也用它），没有跳过的参数，所以宁可漏也不要误报。测试里的假密钥要拼接着写，否则过不了提交前的密钥检查
- ruleo 自己的更新：提示跟在每条命令的结果后面，由内核给（`src/core/updates/notice.ts`，`main.ts` 在结果写出去以后调用）；`self-update`、`changelog` 是内置插件（`src/plugins/self-update/`），要的东西经上下文的 `updates` 拿。为什么这样做见决策的修订 `#revision-update`
  - 查版本只在后台进程里做，不能让命令等网络；起后台进程的 `Io.background` 只有进程外壳 `shell.ts` 给，测试里没有它就不查、不写 `~/.ruleo/update/`
  - 提示只给终端前的人看，agent、CI、`--json`、`--patch`、管道里都没有；出什么错都不影响命令的结果和退出码
  - 状态分两个文件：前台的命令写 `state.json`，检查写 `latest.json`，**不要合成一个**：两边会同时写，合在一起会互相盖掉
  - 全局安装的是哪个包管理器装的，只在 `src/core/updates/install.ts` 里按安装路径认（不问包管理器），每个包管理器怎么认、怎么查最新版本、怎么更新都写在 `RULES` 的一条里，新增包管理器加一条并在 `test/updates/install.test.ts` 加路径；别的包管理器只给出命令，不代替运行。`self-update` 先用插件里的 `isPnpmGlobal`（`src/plugins/self-update/pnpm-global.ts`，上下文不提供运行工具的服务）确认正在运行的是 pnpm 全局安装的再更新；不绕过使用者设的 `minimumReleaseAge`。运行 `pnpm add -g` 以后，旧版本的文件可能已经删了：后面不能再动态 import
  - 发版流程和 `CHANGELOG.md` 的生成还没定（`docs/todo.md`），现在用假的 registry 和日志模拟：`test/updates/release.ts`，手动试用 `pnpm --filter @ruleo/cli simulate-update`
- `ruleo.config.*` 在 lefthook 的 `risky-paths` 里（它决定项目跑哪些团队的检查）：agent 改它要用户确认
- 只有入口 `src/bin.ts` 和进程外壳 `src/shell.ts` 碰 process；内核入口是 `src/main.ts` 的 `run(argv, io)`，要读写的都经 `Io`，返回退出码
  - `bin.ts` 先用 `src/launch.ts`（只用 `node:` 模块，不读 process）决定交不交给项目里装的 ruleo：从 cwd 往上的 `node_modules/@ruleo/cli` 和正在运行的不是同一个包目录时，在同一个进程里 import 它 `bin.ruleo` 指向的入口，自己什么都不注册（信号、编译缓存都由那一份的外壳注册）；不交才动态加载 `shell.ts` 调 `start(入口)`。`bin.ts` 不能静态 import 内核和外壳。`self-update`、`changelog`、`up` 不交（`launch.ts` 的 `OWN_INSTALL_COMMANDS`，`test/launch.test.ts` 对照插件声明），项目那份 `package.json` 的 `ruleoCommands`（内置命令名和别名）里没有这条内置命令时也不交、用全局的（没有这个字段的旧版本、不在清单里的插件命令照旧交）；**新增或改名内置命令、别名时同步改 `ruleoCommands`**（`test/launch.test.ts` 对照 `BUILTIN_PLUGINS`）。`RULEO_USE_GLOBAL` 强制不交，防止来回交的标记记在 `globalThis`（`launch.ts` 的 `DELEGATED_FROM`），不用环境变量。为什么见决策的修订 `#revision-delegate`
  - `shell.ts`：编译缓存（加载内核之前打开）、写完再退出、信号、没接住的异常、拦下 Node 对 `ruleo.config.ts` 的 `MODULE_TYPELESS_PACKAGE_JSON` 提示、退出前比对 `process.getActiveResourcesInfo()` 提醒插件留下的子进程（内核的 `reportLeftovers`，只给终端前的人看）。`self.script` 用 `bin.ts` 传进来的入口，不能用外壳自己的路径（构建以后是带哈希的分块）
- `src/api/` 是插件 API，`src/index.ts` 只转发它（除了声明用的函数，还有内核和插件共用的 `displayWidth`、`suggestion`、`compareStrings`、`isRecord`、`findSecrets`（找格式明确的密钥，`src/api/secrets.ts`）、`unreachableHint`（联网失败时认出连不上、给出检查网络和 VPN 的第一行，`src/api/network.ts`），不要在插件里另写一份；往里加要慎重）；`src/core/` 按执行顺序分阶段：config → registry → command-line → run → output。各模块能引用谁写在本包 `eslint.config.ts` 的 `CORE_DEPENDENCIES`，由 `import/no-restricted-paths` 检查；新增内核模块时在表里加一行。`plugins/` 只能引用 `src/index.ts`
- `info`（`src/plugins/info/`）只描述、不检查。`info layers` 的分层表不写在 CLI 里：加载包目录下的 `.dependency-cruiser.*`，再从它的位置解析出项目装的 `@ruleo/depcruise-config`、调它的 `describeConfig`（`depcruise.ts`），所以 `@ruleo/depcruise-config` 只是本包的 devDependency（测试用），不能放进 `dependencies`。`--json` 里 `data` 的类型在 `types.ts`，改字段要同步 `docs/cli/reference.md`。包的框架来自内核的 `WorkspacePackage.framework`（`generate` 也用它）。配置不是 `defineConfig` 生成的（手写的、JSON）不算错：那个包记进 `unreadable`，其他包照常给；加载失败、共享包太旧或装坏了才报错。读不出含义的改动（整条替换或加了 `exclude` 的分层规则、`forbidden` 里另加的规则）不猜，只标出规则名（`customized`、`extraRules`）
- 内核读 `ruleo.config.ts`、注册插件出错时，要执行的是声明了 `standalone: true` 的内置命令（`create`、`self-update`、`changelog`、`completion`、`bug`）就只警告、只用内置插件照常执行（`src/main.ts` 的 `loadProject`）；外部插件不能写 `standalone`（读配置之前它们还没加载）。新增在项目外也要能用的内置命令时声明它
- 内核里只有两种命令：普通命令（写 `run`）和带子命令的命令（写 `subcommands`，自己不带 `run`）。子命令的全名写 `命令 子命令`（`--json` 的 `name`、状态行、`runCommand` 的名字、报错都用它）。带子命令的命令有两种声明，走同一套注册、解析、执行，不要为哪个命令在内核里加分支；为什么见决策的修订 `#revision-multiple`
  - 每次只执行一条（`ai`、`generate`、`deps`）：每条子命令有自己的 `args`，命令上不能写；`default` 指定只写命令名时执行哪一条；子命令名要紧跟命令名（写反了报 `OPTION_BEFORE_SUBCOMMAND`，给出改好的命令）。几个动作各有参数的命令照这个写，不要用位置参数凑
  - 写了 `multiple: true`（`check`、`info`）：不写子命令时全部执行，可以写几个名字，并发执行、互不影响；`args` 写在命令上、几条共用，子命令上不能写；别的插件用顶层的 `subcommands: { 命令: { 子命令: … } }` 往里加。汇总各插件内容的命令照这个写
- 别名：命令和子命令的声明里写 `aliases`（内置的 `td`、`g`、`up`、`r`、`issue`），只由插件声明、不进 `ruleo.config.ts`。别名和名字一起查重（`registry/create.ts` 的 `lookupCommand` / `lookupSubcommand`，按名字找命令都经过它们），解析时换成名字，输出里一律是名字；按名字匹配声明的地方（`main.ts` 的 `standaloneCommand`）也要认别名。为什么见决策的修订 `#revision-aliases`
- 文字输出的颜色由内核决定开不开（`src/core/io.ts` 的 `shouldColor`：stdout 接着终端、不是 agent、没被 `NO_COLOR` 关掉，`FORCE_COLOR` 强制），插件只读 `mode.color`：是 false 时 `text` 里不能有颜色码，上色用 `node:util` 的 `styleText(…, { validateStream: false })`。状态行内核自己上色；正文分了段（中间有空行）的，内核在它和下一条之间也空一行。`info` 的正文每行不超过 100 列（`src/plugins/info/layout.ts`：按显示宽度对齐、中文按词折行，颜色在对齐之后加），改版式后 `docs/cli/usage.md` 的例子要重新跑一次
- 运行中的状态（`src/core/display.ts`，画在 stderr，只在人对着终端看时有）：要联网、起子进程的步骤用上下文的 `progress(说明, 任务)` 包上，不然看起来像卡住了；知道总数时在任务里调 `report(做完, 一共)` 显示进度条，只报真的做完的；`multiple` 的命令每条子命令内核自动给一行。`progress` 的任务里不能提问，也不能用 `spawnSync` / `execFileSync`（事件循环卡住就画不出来）。内核里执行期间写 stderr 只经 `io.stderr`（已经换成 `display.write`）；转圈时只改行首一个字符、不重画整行，不要改：git 经 ssh 问密码时会被擦掉（`test/display.test.ts` 守着）。状态的符号和颜色只写在 `src/core/status.ts`。打过 `log.warn` 又通过的状态行是 `⚠`，退出码和 `--json` 不变。画面的用例用 `test/terminal.ts` 的 `screenOf` 还原成屏幕再断言。为什么自己画见决策的修订 `#revision-progress`
- 参数只在 `src/core/command-line/` 里解析：`split.ts` 找命令名（命令名前面只认全局参数），`arguments.ts` 用 `node:util` 的 `parseArgs` 分词（非 strict、要 tokens，lint 拦着别处引用）后自己按声明校验。不要依赖 Node 报错的文字
- 报错用 `cliError(code, message)`：`code` 登记在 `src/core/errors.ts` 的 `ERROR_KINDS`（同时决定归类），第一行是一句完整的修改方法。新增一种报错时在 `test/cli.test.ts` 的报错表里加一行，测试按 `code` 断言。插件的声明写错在注册时报（`registry/validate.ts`），算到插件头上
- 报错的最后一行是文档链接（`--json` 的 `error.docs`）：内核的 code 默认链到哪在 `src/core/errors.ts` 的 `ERROR_DOCS`，内置命令的 `UsageError` 默认链到 `docs/cli/reference.md` 里这个命令的那一节（`invoke.ts`），写了 `docs` 的用它；外部插件只认完整地址。文档站（`homepage`）和仓库（`bugs.url`）只写在本包 `package.json`，从入口脚本往上两级的 `package.json` 读（`src/core/updates/package.ts`，和 `updates.current()` 共用一次读取），没配时不输出链接。为什么见决策的修订 `#revision-docs-links`
- 多半是 ruleo 自己的问题时（`errors.ts` 的 `reportTarget`：`internal`、内置插件运行时出的错；外部插件的归插件）报错后面提示 `pnpm ruleo bug`，同时记进 `~/.ruleo/bugs/`（`src/core/services/bug-records.ts`，脱敏、只留 10 条，同步写：没接住的异常报完进程就退出）。记录的模块只在出错和 `ruleo bug` 时加载（内置命令开始执行时在后台预先加载，给没接住的异常用），上下文的 `bugs` 建的时候不读文件（`test/process.test.ts` 守着）。会触发这类错的用例要用 `useHome()`，不然会写进真实的家目录
- 插件 API 的类型：参数用 `defineArguments` 单独声明，`run` 模块用 `defineRun<typeof 声明, 选项>`，`definePlugin` 检查两边对不对得上。`src/api/command.ts` 里的函数类型按「args 的类型」参数化，不要改成按声明参数化（TypeScript 会判断不出它随声明怎么变，对不上的 `run` 不再报错）；`test/types.test.ts` 守着，由 `pnpm typecheck` 检查
- 仓库的 lint 不允许标识符里出现 `args`、`dir` 这样的缩写（`lint:fix` 会自动改名，改出 `arguments_` 这种名字时要手动换成有意义的）：类型和函数用全称（`defineArguments`、`ArgumentsSpec`），属性名 `args`、`dir` 不受影响
- 上下文（`src/api/context.ts`）只放内核本来就知道、或几条子命令要共用一份的东西，不提供运行工具和 git 的服务。插件要环境变量用上下文的 `env`，不读 `process.env`（测试里给的环境变量才管用）。要在别的时候再运行一次 ruleo（如写进工具的 hook）时用 `self`（Node 和入口脚本的路径，由进程外壳给出）。`workspace` 自己读 `pnpm-workspace.yaml`，认不出的写法改用 `pnpm ls`
- 测试分层见 `docs/cli/development.md` 的「测试的写法」：绝大多数用例用 `src/testing.ts` 的 `runCli` 在进程内跑（临时项目里写 `.ts` 插件），只有进程层面的事（退出码、管道、信号、懒加载、编译缓存、交给项目里的 ruleo、留下的子进程）在 `test/process.test.ts` 里起进程。改了 `bin.ts`、`launch.ts`、`shell.ts` 在那里加用例。内核的用例在 `test/` 下，用测试插件自己的 `hello:all`（`multiple`）和 `hello:sub`，不依赖内置的子命令（`cli.test.ts` 里有两处写了内置命令的清单和数量，新增内置插件时要改）；内置插件的用例在 `test/<插件>/` 下

## 创建项目（`ruleo create`，`packages/templates/`、`packages/create/`）

- 实现只有一份：流程在 `@ruleo/cli` 的 `src/plugins/create/`（命令 `ruleo create`），拉取、读 `templates.json`、按层组合、写入、记下来源、`git init` 在库 `@ruleo/templates`；`@ruleo/create` 只在加载 `@ruleo/cli/bin` 之前把 `create` 插进 `process.argv`（`pnpm create @ruleo` 只认这个包名），**不要往里加逻辑**。所以 create 插件的报错和提示只写参数、不写命令名。为什么见 `docs/design/decisions/ruleo-cli.md#revision-create`，维护说明在 `docs/contributing/create.md`
- 只管流程，模板内容在独立的模板仓库里，不要把模板文件加进本仓库。原因见 `docs/design/decisions/create.md`
- 质量工具按模板固定，**不要加让使用者关闭 lint / 检查的开关**；将来的创建选项只放业务选择（路由、状态管理、CSS 方案）
- 组合规则：`package.json` 深合并（同键不同值报错），其他文件重复报错；改规则时先在 `packages/templates/test/compose.test.ts` 加用例
- 生成的项目在根目录 `package.json` 的 `ruleo.template` 记下模板名、层，按 git 拉取时还有地址、ref、提交（`src/provenance.ts`）；只在本机有效的（本地目录、bundle 文件、`file://`、绝对路径）、带密码的地址不记地址和 ref。不写进 `ruleo.config.ts`：模板的 Knip 会报它没人用、tsconfig 也不包含它。改字段时同步 `docs/reference/create.md#provenance`，旧项目没有新字段也要能读
- 库里报错用 `TemplateError`（第一行是一句完整的修改方法）；create 插件按出错的步骤换成 `CREATE_*` 的 `UsageError`（`errors.ts`），新 code 同步 `docs/reference/create.md#errors`。库里的路径按传进去的 `cwd` 解析，不用进程的 cwd；运行 git 读 `process.env`，ruleo 的测试里用 `vi.stubEnv`
- 端到端测试在 `packages/cli/test/create/`（进程内 `runCli`，临时模板仓库，真实拉取和 git init）；`packages/create/test/` 只确认转发
- `upgrade-template`（`src/plugins/create/upgrade.ts`，合并在 `packages/templates/src/upgrade.ts`）：以 `ruleo.template.commit` 为基准三方合并。先算完全部改动再写；项目删掉的不加回来，冲突时 `package.json` 留项目的值、文本写标记。改规则时先在 `packages/cli/test/create/upgrade.test.ts` 加用例，同步 `docs/reference/create.md#upgrade`
- 模板仓库还没有确定地址，`packages/templates/src/source.ts` 的 `DEFAULT_SOURCE` 为空，运行时要写 `--source` 或配 `ruleo.config.ts` 的 `generate.source`

## 代码约定

- 只用命名导出，禁止 `export default`（配置文件除外），由 lint 检查
- 应用内用 `@/` 别名引用 `src/`；跨包用 `@ruleo/xxx`
- 类型导入使用 `import type`
- 文件开头的说明注释和第一条 import 之间空一行：紧贴着的注释会被当成那条 import 的注释，`lint:fix` 排序时跟着它一起移走
- 测试和源文件放在一起：`Xxx.tsx` 旁边放 `Xxx.test.tsx`（Vitest + Testing Library，已开启 globals）

## 已知约束

- 所有配置和脚本都用 TS 写（`eslint.config.ts`、`vite.config.ts`、`configs/eslint-config/**/*.ts`）：
  - 每个包有两个 tsconfig：`tsconfig.json` 管 `src/`（浏览器，无 Node 类型）；`tsconfig.node.json` 管配置文件（Node）
  - `configs/eslint-config` 在仓库内不构建，由 Node 原生类型擦除直接运行：相对导入必须带 `.ts` 后缀（各包 `eslint.config.ts` 用 `requireImportExtensions` 让 `import/extensions` 检查；`GLOB_NODE` 的文件默认就查），只能用可擦除语法（不能用 `enum`、`namespace`、参数属性）。src 同样由 Node 直接运行的 `cli`、`create`、`templates`、`depcruise-config`、`stylelint-config`、`vite-config` 也开了 `requireImportExtensions: ['src/**']`；`frame` 由使用方打包，不开
  - 发布时才构建：`publishConfig.exports` 指向 tsdown 构建的 `dist/`，`prepack` 自动构建，**必须用 `pnpm publish`**（npm 不认 `publishConfig.exports`）。`test/package.test.ts` 会打包、装进临时项目，用 `.mjs` / `.ts` 配置真实跑一次（需要联网拿依赖元数据）。运行时要用的包放 `dependencies`，`eslint` / `oxlint` 是 peer；包内的文件路径一律相对包自身
  - ESLint 通过 jiti 加载 `eslint.config.ts`
- TypeScript 固定为 `~6.0`：typescript-eslint 目前还不支持 TS 7
- Node 要求 `^22.22.2 || ^24.15.0 || >=26`（依赖要求的交集，stylelint、jsdom 等决定），`.nvmrc` 写 `24`，`pnpm-workspace.yaml` 开了 `engineStrict`（版本不符时 install 失败）。根目录和每个在 Node 里运行的 `configs/*`、`packages/*` 的 `engines.node` 保持一致（只在浏览器里用的 `frame`、纯 CSS 的 `tailwind-utilities` 不写，免得限制使用方）；升级依赖后 install 报某个依赖的 `ERR_PNPM_UNSUPPORTED_ENGINE` 时，一起调整范围，并同步模板 base 层和 `docs/guide/getting-started.md`
- `@ruleo/ts-config` 的 `base.json` 不设 `jsx`，由 `react-*.json`（`react-jsx`）/ `vue-*.json`（`preserve` + `jsxImportSource: vue`）设置；Vue 配置是自己写的，不继承 `@vue/tsconfig`（原因见 `docs/design/decisions/typescript.md`），Vue 项目用 `vue-tsc` 做类型检查
- tsconfig 里不要用 `baseUrl`（TS 6 已废弃），`paths` 写相对路径 `./src/*`，由各项目自己写（共享预设不预置，原因见 `docs/design/decisions/typescript.md`）
- 共享 tsconfig 开启了 `incremental`，`tsBuildInfoFile` 用 `${configDir}` 写到各包的 `node_modules/.cache/tsc/`（每个预设的文件名都不同）；新增共享 tsconfig 时也要给它一个不重名的 `tsBuildInfoFile`
- `pnpm-workspace.yaml` 开了依赖的供应链防护（原因见 `docs/design/decisions/supply-chain.md`）：只安装发布满 1 天的版本（`@ruleo/*` 除外），新依赖带安装脚本时 `pnpm install` 直接失败。遇到时停下来告诉用户是哪个包、脚本做什么，不要自己改这个文件（它在 `risky-paths` 里）
- `oxlintrc.json` 的 `overrides` 只能用花括号 glob（`**/*.{ts,tsx}`），不能用 extglob（`?([cm])ts`）：oxlint 不支持，会让规则静默失效；`configs/eslint-config/src/globs.ts` 保持同样的写法，两边好对照

## Git hooks（lefthook，试验中）

- 通用规则在 `configs/lefthook-config/`：每条规则一个文件，按 hook 放在 `src/` 下的同名目录（`src/pre-commit/`、`src/commit-msg/`、`src/pre-push/`），入口 `lefthook.yml` 按顺序组合，每个文件做什么见该包的 `README.md`
- 本地 hooks 只检查这次提交的增量（暂存的文件、受影响的包、要推送的提交），pre-push 只有一条 `linear-history`，不要往里加慢的检查；完整检查（`pnpm verify`）靠手动运行和远端 CI（`.github/workflows/verify.yml`，只准备环境再跑 `pnpm verify`，检查逻辑不写进去）
- 根目录 `lefthook.yml` 只引用入口，再排除故意违规的 `configs/eslint-config/test/fixtures/**`；本仓库特有的 job 也写在这里，合并后根目录的 job 先执行
- pre-commit 依次是：只读检查（禁止文件、密钥、关键路径、lockfile）→ oxlint / ESLint / stylelint / Prettier（自动修复并重新暂存，跳过压缩产物）→ typecheck（只查暂存改动所在的包和依赖它们的包，经 turbo 执行各包的 `typecheck` 脚本，新包要提供这个脚本；这些包里有未暂存的改动或未跟踪的文件时会报错，先 `git add` 或 stash）
- `linear-history`（pre-push）：要推送的提交里不能有合并提交，同步主分支用 `git rebase`，不用 merge。同一个脚本的 `check <目标分支>` 给 CI 用；真正的限制在代码平台的设置里，见 `docs/guide/git-hooks/linear-history.md`
- typecheck 默认不查 monorepo 根目录的文件；没有 turbo 的 pnpm monorepo 里根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包时（只在 devDependencies 里用的工具型根目录不算）（模板生成的项目：根目录是应用，`packages/http` 是请求层），根目录本身算一个包，加 `--include-workspace-root` 检查
- 输出只有失败的 job（入口的 `output: [failure]`），全部通过时不输出。VS Code 的 Git 弹窗只显示错误输出的第一行，所以脚本失败时第一行必须是一句完整的说明；lefthook 因此固定在 `~2.2.2`（2.3.2 起会在前面多打一行，关不掉），升级前看 e2e 测试过不过
- 规则自动识别 agent（看 agent 工具设的环境变量，清单在 `risky-paths.sh` 的 `is_agent` 和 `packages/cli/src/core/io.ts` 的 `AGENT_VARIABLES`，两边要一起改，新增的要有来源，见 `docs/guide/git-hooks/ai-agents.md#detect`）：`risky-paths`（改关键配置）对 agent 是阻断。被拦住时先尝试去掉这些改动；确实需要的，停下来把清单和理由告诉用户，由用户运行 `approve`，**不要自己运行**
- 有判定逻辑的规则写成 `src/scripts/<规则名>.sh`（POSIX sh，可单独运行测试），yml 里只调用；只调用一个工具的规则保持内联
- 测试在 `configs/lefthook-config/test/`（随 `pnpm verify` 运行）：配置结构 / 脚本 / 端到端（临时仓库里真实的 `git commit`）三层。改规则行为时先加用例，新规则至少一个「拦下」和一个「放行」的端到端用例
- hook 失败时按 `fail_text` 的提示修复，**不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过**
- 关闭共享规则用 hook 级别的 `exclude_tags`（tag 与规则文件同名）；不要写只有部分字段的同名 job，过不了 `lefthook validate`
- `extends` 路径相对仓库根目录而不是当前文件，写错会被静默忽略；改完用 `pnpm exec lefthook dump` 确认合并结果
- 根 `package.json` 的 `prepare` 在 `pnpm install` 后自动安装 hooks；手动触发调试用 `pnpm exec lefthook run pre-commit --no-auto-install`

## 文档

- 文档站按读者的任务分四类，不按包平铺：`docs/guide/`（入门和日常操作；从入门到深入分「开始 / 基础 / 工具 / 进阶」四层，以 create-ruleo 生成的项目为主线，每个工具一个子目录）、`docs/reference/`（按条目查的规则、预设、选项）、`docs/design/`（原理和架构决策）、`docs/contributing/`（维护者）。例外是命令行 ruleo：它的使用、参考、写插件和开发都在自己的栏目 `docs/cli/`（导航的「CLI」，侧边栏 `CLI_SIDEBAR`），不拆进四类；`create`、`turbo-discover` 的指南仍在 `docs/guide/`。一页放哪类、指南怎么写（先给例子、主线要短、设计理由放 `::: info 为什么……`），见 `docs/contributing/docs.md`；导航和侧边栏在 `docs/.vitepress/config.ts` 的 `NAV` 和 `*_SIDEBAR` 常量
- 模板仓库的每个模板带一份给 agent 的 `AGENTS.md`（`CLAUDE.md` 只写 `@AGENTS.md`）：共享包改了分层、报错处理方式、hooks 行为时，同步改它
- `docs/guide/project.md` 和各工具的概览页原样展示模板仓库里的配置文件（`tsconfig.json`、`eslint.config.ts` 等）：模板改了这些文件，或共享包改了入口写法，要同步更新这些页面
- 做出新的架构选型、或推翻已有选型时，在 `docs/design/decisions/` 下新增/更新一篇（格式见 `docs/contributing/docs.md`），并在 `docs/.vitepress/config.ts` 的 `DESIGN_SIDEBAR` 中按主题分组加链接
- 被推翻的决策不删除，状态改为"已废弃"并链接到新决策

## 提交信息

用 Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:` / `chore:` 等）。简单改动只写一行标题；涉及多处的改动，空一行后用 2～5 条 `- ` 列出改了哪几点，每条一句话，不罗列文件名、不写大段说明（由 `commit-body` hook 检查）。不加 `Co-Authored-By: Claude …` 之类的署名行。
