# Lint：ESLint 为主，oxlint 为辅

- 状态：已采纳
- 日期：2026-11-04（2026-11-11 修订：不再从 ESLint 配置生成 oxlint 配置，见[修订记录](#修订记录)）

## 背景

Lint 是把架构约定变成"硬规则"的主要手段，规则会越来越多。我们希望：

1. 规则只写一份，所有包共享；
2. lint 足够快，频繁运行（AI 每次改动后都会跑）也不心疼；
3. 规则覆盖面不因为追求速度而缩水。

oxlint 很快，但还不支持全部 ESLint 插件（如 perfectionist、`@eslint-react`、`no-restricted-syntax`、Vue 模板规则）；只用 ESLint 则规则全但慢。

4. 配置要简单：改一条规则不应该牵扯生成脚本和两个工具之间的对齐。

## 决策

- 规则在 `packages/eslint-config/src/` 中定义，默认规则集包括 js / typescript strict / unicorn / import / jsdoc / perfectionist / react / vue。ESLint 按它执行，规则以它为准
- oxlint 配置 `packages/eslint-config/oxlintrc.json` 是手写的，随包发布，做法与 create-vue 模板相同：只开启各插件的 `correctness` 分类，让 oxlint 先跑一批规则
- 使用方在项目根目录的 `.oxlintrc.json` 里 `extends` 它，只补 `env` 和 `ignorePatterns`（oxlint 的 extends 不继承这两项）；本仓库根目录也这样引用
- `defineConfig` 从 `tsconfigRootDir` 向上找到最近的 `.oxlintrc.json`，由 `eslint-plugin-oxlint` 读取并自动关闭 oxlint 已经在跑的规则，**每条规则只由一个工具执行**。读的是使用方实际运行的配置，使用方在 oxlint 里增删规则时 ESLint 跟着变
- 与 ESLint 配置冲突的规则（选项或级别不同、ESLint 配置对某类文件关闭了它）在 `oxlintrc.json` 里设为 `"off"`，交给 ESLint
- 每个包的 `lint` = `oxlint && eslint`，ESLint 开启基于文件内容的缓存
- 框架按包开启：`defineConfig({ react: true })` / `defineConfig({ vue: true })`
- 格式化交给 Prettier，lint 中不含格式类规则

## 原因

- **ESLint 配置为准**：规则的选项、级别、按文件类型的放宽都只写在 ESLint 配置里。oxlint 一侧不重复写这些，只声明「开启 correctness」，冲突的规则直接关掉。
- **不生成**：oxlint 配置只有几十行，手写比维护一套生成流程简单；oxlint 少跑一些规则换来的是改规则时不需要想着两个工具。
- **分工而不是叠加**：同一条规则两个工具都跑，既浪费时间又会重复报错。
- **oxlint 先跑**：它快，常见错误几秒内就能发现。
- **保留社区前缀**（`@typescript-eslint/`、`unicorn/`、`import/` 等）：报错信息能直接搜到官方文档，AI 也更熟悉这些名字。`import/` 实际由 eslint-plugin-import-x 提供。
- **格式交给 Prettier**：格式问题自动修复即可，不应该占用 lint 报错的注意力。

## 用测试守住分工

两份手写的配置可能不一致，`correctness` 包含哪些规则也会随 oxlint 版本变化，所以 `packages/eslint-config/test/` 有三层测试，随 `pnpm verify` 运行：

| 层     | 检查什么                                                                                    |
| ------ | ------------------------------------------------------------------------------------------- |
| 样例   | 真实运行 oxlint + ESLint，`// expect: 规则名` 标记恰好报一次                                |
| 一致性 | 每类文件：规则不重复、不丢失，oxlint 执行的规则与 ESLint 配置不冲突（级别、选项、是否关闭） |
| 快照   | 每类文件每条规则由谁执行、级别、选项                                                        |

一致性测试失败时会列出冲突的规则，在 `oxlintrc.json` 里把它们设为 `"off"` 即可。

## 规则文档页

文档站的 [Lint 规则](/reference/eslint/rules) 页列出规则集中每条生效的规则，按文件类型列出执行者（oxlint / ESLint）、级别和选项，可按插件、文件类型、执行者筛选。项目约定和有偏好选项的规则带有正反例，展开后对照展示不期望和期望的写法，悬停可查看报错。

页面数据在构建文档时生成，没有手写的规则列表：

- 全部规则直接从规则配置计算，与规则快照共用同一个函数。为保证没有规则被漏掉，测试会为配置中每个 `files` glob 造一个样例路径，要求它上面的每种规则设置都出现在某个代表性文件上
- 正反例放在 `packages/eslint-config/test/fixtures/examples/`，和样例测试共用：反例必须报出标记的错误，正例必须零报错
- 浏览器里不运行 linter（例子用 shiki 在构建时高亮）

没有选择 fork `@eslint/config-inspector` 来展示：它加载的是分工后的 ESLint 配置，oxlint 执行的规则在里面显示为关闭；而且维护一个 Nuxt 应用的 fork 成本高。inspector 继续用于排查「某个文件生效了哪些配置」。

## 代价与约束

- oxlint 只承担一部分规则（`.ts` 文件约 80 条，其余 430 多条由 ESLint 执行），大仓库里 ESLint 会比「尽量都交给 oxlint」慢。觉得慢时可以在 `oxlintrc.json` 里多开规则，不需要恢复生成。
- oxlint 的 `correctness` 会带来一些 ESLint 配置里没有的规则（如 `oxc/*`、部分 `react/*`），它们也会报错；有误报的在 `oxlintrc.json` 里关掉。vitest 插件因此没有交给 oxlint：它的 correctness 规则比我们选用的多得多。
- `correctness` 包含哪些规则由 oxlint 版本决定，`oxlint` 和 `eslint-plugin-oxlint` 要一起升级，升级后看规则快照的 diff。
- 在 override 里关闭 typescript-eslint / react-hooks 的规则要用 ESLint 一侧的名字（`@typescript-eslint/xxx`、`react-hooks/xxx`），否则 `eslint-plugin-oxlint` 不会在 ESLint 里保留它（一致性测试会报「丢失」）。
- `oxlintrc.json` 的 `overrides` 只能用花括号 glob，不能用 extglob：oxlint 不支持，会让规则静默失效。
- oxlint 配置全仓库共用：oxlint 侧的 React 规则作用于所有 `.tsx`，Vue 规则作用于所有 `.vue`，不受各包开关影响。
- Vue：`.vue` 由 `@vue/eslint-config-typescript` 解析；`defineConfigWithVueTs` 只包住 Vue 自己的配置，否则会对所有 `.ts` 开启 projectService，变慢且容易解析失败。

## 修订记录

**2026-11-11：不再从 ESLint 配置生成 oxlint 配置。**

原先的做法是用 `@oxlint/migrate` 把 ESLint 配置里 oxlint 支持的每一条规则生成到 `.oxlintrc.json`（`pnpm lint:sync`），级别和选项逐条对齐，让 oxlint 承担尽可能多的规则。代价是一整套配套设施：生成脚本、规则名换算、对 `eslint-plugin-oxlint` 的兜底、「改规则后必须同步」的约定，以及规则选项不能用正则字面量之类的约束。

考虑过的替代方案：

- **只用 oxlint，ESLint 插件通过 JS Plugins 加载**（oxlint 官方迁移文档推荐的最终形态）：要把规则改写成 oxlint 配置，且 Vue 模板规则、`no-restricted-syntax` 等核心规则能否运行没有验证。
- **只用 ESLint**：最简单，但放弃了 oxlint 的快速反馈。
- **create-vue 模板的做法（采纳）**：两个工具都保留，`.oxlintrc.json` 手写，只声明规则分类。ESLint 配置不用改，也不需要生成。
