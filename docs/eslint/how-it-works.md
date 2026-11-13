# 工作原理

只是日常使用的话读 [日常使用](./daily-use) 就够了。想调整规则、或者想知道某个行为的原因时，再读这篇。

## defineConfig 生成了什么 {#compose}

`defineConfig` 返回一个 ESLint flat config 数组。ESLint 对每个文件从前往后合并这些配置，后面的覆盖前面的，所以顺序很重要：

```mermaid
flowchart TB
  base[1 基础设置<br/>默认忽略的目录、tsconfigRootDir] --> rules
  subgraph rules [2 通用规则：所有项目都有]
    direction LR
    js[JavaScript] --> comments[压掉检查的注释] --> ts[TypeScript] --> unicorn[unicorn] --> imports[import] --> jsdoc[JSDoc] --> sorting[排序] --> antfu[antfu] --> tests[测试]
  end
  rules --> fw[3 框架规则<br/>react: true / vue: true 时才有]
  fw --> project[4 项目约定<br/>只用命名导出等]
  project --> disables[5 按文件类型放宽<br/>.d.ts、脚本、测试]
  disables --> user[6 你自己的配置<br/>defineConfig 后面的参数]
  user --> ox[7 关掉 oxlint 负责的规则]
  class user ghHit
```

- 你自己的配置排在第 6 步，能覆盖前面所有的规则
- 第 7 步排在最后，所以在 `eslint.config.ts` 里改 oxlint 负责的规则不会生效（见 [配置与定制](./configuration#oxlint-rules)）

每一步在配置里都有名字（如 `ruleo/typescript/rules`），用 config inspector 查看时能看到每条规则来自哪一步。

## 按文件类型调整 {#file-types}

同一套规则作用于不同类型的文件时，有些地方要放宽或补充：

| 文件                                                                                 | 和普通 `.ts` 文件的区别                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `.ts` / `.tsx` / `.vue`                                                              | 开启 TypeScript 规则（`.js` 没有）                                         |
| `.vue`                                                                               | 命名规范（`naming-convention`）不检查；允许 `export default`               |
| `.jsx` / `.tsx`                                                                      | `react: true` 时开启 React 规则                                            |
| 测试：`*.test.*`、`*.spec.*`、`__tests__/`                                           | 开启 Vitest 规则；回调嵌套放宽到 5 层（describe → it → 回调本来就有 3 层） |
| `.d.ts`                                                                              | 不检查受限语法（如 `export default`）、重复 import、未使用的变量           |
| 运行在 Node 上的文件：`*.config.*`、`scripts/`、`.cjs`、VitePress 的配置和数据加载器 | 有 Node 全局变量；允许 `export default`（工具的配置文件需要默认导出）      |
| `scripts/`                                                                           | 允许 `console`                                                             |
| `.cjs`                                                                               | 允许 `require`                                                             |

## 和 oxlint 怎么分工 {#oxlint}

### oxlint 跑哪些规则

本包带了一份手写的 oxlint 配置，使用方的 `.oxlintrc.json` 通过 `extends` 引用它。它只做一件事：开启 oxlint 各插件中 `correctness` 分类的规则。这一类是「几乎可以肯定写错了」的代码，比如自己赋值给自己、`if` 和 `else if` 写了相同的条件。

其中少数规则在 ESLint 配置里的级别、选项和 oxlint 默认的不一样，或者 ESLint 配置对某类文件关掉了它。这些在 oxlint 配置里设为 `"off"`，交给 ESLint 按自己的设置执行。

### ESLint 怎么知道哪些规则该关

```mermaid
flowchart LR
  dir[tsconfigRootDir] -->|逐级向上找| rc[最近的 .oxlintrc.json<br/>含 extends 进来的规则]
  rc -->|eslint-plugin-oxlint 读取| off[在 ESLint 里<br/>关掉同名规则]
```

ESLint 读的是 oxlint 实际使用的那份配置，所以你在 `.oxlintrc.json` 里增删规则，ESLint 会跟着变。

两个工具的规则名有几处不同（oxlint 的 `typescript/xxx` 在 ESLint 里叫 `@typescript-eslint/xxx`，`react/rules-of-hooks` 叫 `react-hooks/rules-of-hooks`），关规则时会换算成 ESLint 的名字。

### 各自跑多少条

以开启了 React、Vue 的配置为例：

| 文件   | oxlint | ESLint |
| ------ | ------ | ------ |
| `.ts`  | 80     | 441    |
| `.tsx` | 109    | 501    |
| `.vue` | 110    | 549    |

oxlint 跑的条数不多，但都是最常见的错误，而且它在 ESLint 之前跑，几乎不花时间就能给出第一批反馈。

### 压掉 oxlint 规则的注释 {#directives}

oxlint 认 `eslint-disable` 注释，所以压掉 oxlint 执行的规则也写 `eslint-disable`。麻烦在 ESLint 一侧：这条规则在 ESLint 里是关掉的，ESLint 看不到它的报错，会把注释当成没用上，报 `Unused eslint-disable directive`。

本包的处理是：ESLint 输出结果前，去掉这类「未使用」报错中点名 oxlint 规则的部分。是不是 oxlint 规则按文件判断，和 ESLint 关掉规则用的是同一份 oxlint 配置。

| 注释压掉的规则    | 注释用上了 | 注释没用上（过期了）        |
| ----------------- | ---------- | --------------------------- |
| ESLint 执行的规则 | 不报       | 报错，`lint:fix` 能自动删掉 |
| oxlint 执行的规则 | 不报       | **不报**                    |

没用上的 oxlint 规则注释没人报，是因为 oxlint 自己的检查（`--report-unused-disable-directives`）帮不上忙：oxlint 不知道 ESLint 的报错，会反过来把压掉 ESLint 规则的注释全报成没用上。

一条注释同时点名两类规则、又都没用上时，只报 ESLint 规则那部分，也不提供自动修复，免得把 oxlint 规则一起删掉。

### oxlint 的配置是整个仓库共用的

oxlint 只读仓库根目录的一份配置，不认识各个包的 `react` / `vue` 开关。所以在 monorepo 里，oxlint 的 React 规则作用于所有 `.tsx`，Vue 规则作用于所有 `.vue`，不管这个包有没有开启。

## Vue 文件怎么解析 {#vue}

`.vue` 文件由 Vue 官方的 `@vue/eslint-config-typescript` 解析（create-vue 模板也用它），`<script>` 部分交给 TypeScript 解析器。所以：

- `<script>` 必须写 `lang="ts"`（`vue/block-lang` 检查）
- 必须用 `<script setup>` 或 Composition API（`vue/component-api-style` 检查）
- oxlint 只检查 `<script>` 部分，`<template>` 里的规则全部由 ESLint 执行

## 缓存 {#cache}

`lint` 脚本给 ESLint 开了缓存，放在各包的 `node_modules/.cache/eslint/`。文件内容没变、配置也没变时，ESLint 直接用上次的结果。升级本包、改了规则后，缓存会自动失效，不需要手动清。

## 接着读

- 这些做法背后的原则：[设计理念](./design)
- 想改本包的规则：[编写与测试规则](./contributing)
