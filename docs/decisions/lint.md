# Lint：规则唯一来源，oxlint + ESLint 分工执行

- 状态：已采纳
- 日期：2026-11-04

## 背景

Lint 是把架构约定变成"硬规则"的主要手段，规则会越来越多。我们希望：

1. 规则只写一份，所有包共享；
2. lint 足够快，频繁运行（AI 每次改动后都会跑）也不心疼；
3. 规则覆盖面不因为追求速度而缩水。

oxlint 很快，但还不支持全部 ESLint 插件（如 perfectionist、`@eslint-react`、`no-restricted-syntax`、Vue 模板规则）；只用 ESLint 则规则全但慢。

## 决策

- 规则只在 `packages/eslint-config/src/` 中定义，默认规则集参考 witheslint（js / typescript strict / unicorn / import / jsdoc / perfectionist / react / vue）
- `pnpm lint:sync` 用 `@oxlint/migrate` 把 oxlint 支持的规则生成到根目录 `.oxlintrc.json`（生成文件，不手改）
- ESLint 配置末尾自动关闭 `.oxlintrc.json` 已启用的规则，**每条规则只由一个工具执行**
- 每个包的 `lint` = `oxlint && eslint`，ESLint 开启基于文件内容的缓存
- 框架按包开启：`defineConfig({ react: true })` / `defineConfig({ vue: true })`
- 格式化交给 Prettier，lint 中不含格式类规则

## 原因

- **单一来源**：如果 oxlint 和 ESLint 各写一份配置，迟早会不一致。从 ESLint 配置生成 oxlint 配置，保证两边语义相同。
- **分工而不是叠加**：同一条规则两个工具都跑，既浪费时间又会重复报错。分工后 oxlint 承担大部分规则，ESLint 只跑剩下的部分。
- **oxlint 先跑**：它快，常见错误几秒内就能发现。
- **保留社区前缀**（`@typescript-eslint/`、`unicorn/`、`import/` 等）：报错信息能直接搜到官方文档，AI 也更熟悉这些名字。`import/` 实际由 eslint-plugin-import-x 提供。
- **格式交给 Prettier**：格式问题自动修复即可，不应该占用 lint 报错的注意力。

## 用测试守住分工

分工逻辑本身容易出错（规则名映射、glob 不兼容等），所以 `packages/eslint-config/test/` 有三层测试，随 `pnpm verify` 运行：

| 层     | 检查什么                                                            |
| ------ | ------------------------------------------------------------------- |
| 样例   | 真实运行 oxlint + ESLint，`// expect: 规则名` 标记恰好报一次        |
| 完整性 | 每类文件：分工后规则不重复、不丢失，oxlint 的级别和选项与源配置一致 |
| 快照   | 每类文件每条规则由谁执行、级别、选项                                |

## 规则文档页

文档站的 [Lint 规则](/rules/) 页列出规则集中每条生效的规则，按文件类型列出执行者（oxlint / ESLint）、级别和选项，可按插件、文件类型、执行者筛选。项目约定和有偏好选项的规则带有正反例，展开后对照展示不期望和期望的写法，悬停可查看报错。

页面数据在构建文档时生成，没有手写的规则列表：

- 全部规则直接从规则配置计算，与规则快照共用同一个函数。为保证没有规则被漏掉，测试会为配置中每个 `files` glob 造一个样例路径，要求它上面的每种规则设置都出现在某个代表性文件上
- 正反例放在 `packages/eslint-config/test/fixtures/examples/`，和样例测试共用：反例必须报出标记的错误，正例必须零报错
- 浏览器里不运行 linter（例子用 shiki 在构建时高亮）

没有选择 fork `@eslint/config-inspector` 来展示：它加载的是分工后的 ESLint 配置，oxlint 执行的规则在里面显示为关闭；而且维护一个 Nuxt 应用的 fork 成本高。inspector 继续用于排查「某个文件生效了哪些配置」。

## 代价与约束

- 修改规则后必须跑 `pnpm lint:sync`，否则 `.oxlintrc.json` 与源配置不一致（完整性测试会失败）。
- `globs.ts` 只能用花括号 glob，不能用 extglob：oxlint 不支持，会让规则静默失效。
- 规则选项里不能用正则字面量（无法序列化到 JSON）。
- `.oxlintrc.json` 全仓库共用：oxlint 侧的 React 规则作用于所有 `.tsx`，Vue 规则作用于所有 `.vue`，不受各包开关影响。
- Vue：`.vue` 由 `@vue/eslint-config-typescript` 解析；`defineConfigWithVueTs` 只包住 Vue 自己的配置，否则会对所有 `.ts` 开启 projectService，变慢且容易解析失败。
