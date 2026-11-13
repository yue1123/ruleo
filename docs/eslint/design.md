# 设计理念

使用时不需要读这篇。想理解某条规则、某个行为为什么是这样，或者准备修改本包时再读。

## 约定写进规则，而不是写进说明 {#rules-not-docs}

「只用命名导出」「类型导入写 `import type`」写在 CLAUDE.md 或团队文档里，人会忘，AI agent 多数时候遵守、但不保证。写成 lint 规则后：

- 编辑器里写代码时就能看到，不用等 review
- 报错信息就是说明：agent 读到报错，知道改什么。本包自己写的报错信息会带上原因（如「使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）」）
- 能自动修复的直接修好，人和 agent 都不用记顺序、格式这类细节

所以本包的规则比常见的预设更严：不只查「写错了」，也查「不符合约定」。

## 收紧容易被用来绕过检查的写法 {#no-bypass}

被检查拦住时，最省事的办法往往不是修好代码，而是让检查闭嘴：写个 `any`、加一行 `eslint-disable`、把失败的测试 `.skip` 掉。这类改动通常只有一行，混在大段 diff 里很难被注意到。agent 尤其容易走这条捷径。

本包对这些写法的处理是：能禁止的禁止，禁止不了的要求写明原因，让它们在 review 时显眼。

| 写法                                                | 处理                                            |
| --------------------------------------------------- | ----------------------------------------------- |
| `any`                                               | 报错（typescript-eslint strict 默认如此，保留） |
| `eslint-disable`、`@ts-ignore`                      | 必须点名规则并写原因                            |
| `oxlint-disable`                                    | 不允许，统一写 `eslint-disable`，才查得到原因   |
| `@ts-nocheck`、测试里的 `.skip`、覆盖率 ignore 注释 | 不允许                                          |
| 测试里残留的 `.only`                                | 不允许：它让其他测试被静默跳过，CI 却显示通过   |

具体写法见 [日常使用：压掉一条规则](./daily-use#disable)。

## 规则只写一份 {#single-source}

规则做成 npm 包，各个项目只写一行 `defineConfig`。和 `@ruleo/tsconfig`、`@ruleo/lefthook-config` 一样：规则有改进时，项目升级包版本就能拿到，不用在每个项目里各改一遍。

oxlint 的配置也随包发布，使用方用 `extends` 引用，同样不用自己维护规则列表。

## ESLint 为准，oxlint 只负责提速 {#eslint-first}

只用 ESLint，规则全但慢；只用 oxlint，快但不支持一部分插件（perfectionist 排序、`@eslint-react`、`no-restricted-syntax`、Vue 模板规则）。所以两个都用，但地位不同：

- **ESLint 配置是唯一的规则来源**：级别、选项、按文件类型的放宽都只写在 ESLint 配置里
- **oxlint 只声明「跑 correctness 这一类」**，不重复写规则。和 ESLint 配置冲突的，在 oxlint 一侧直接关掉

这样改一条规则只需要改一处，不用想着两个工具怎么对齐。代价是 oxlint 只承担了一小部分规则，大仓库里不如「尽量都交给 oxlint」快。觉得慢时可以在 `.oxlintrc.json` 里让 oxlint 多跑一些（见 [配置与定制](./configuration#oxlint)）。

曾经用脚本把 ESLint 配置生成为 oxlint 配置，让 oxlint 承担尽可能多的规则，后来放弃了。过程和考虑过的方案见 [架构决策：Lint](/decisions/lint#修订记录)。

## 每条规则只由一个工具执行 {#no-overlap}

同一条规则两个工具都跑，既浪费时间又会把同一个问题报两次。所以 ESLint 自动关掉 oxlint 正在跑的规则，而且读的是 oxlint 实际使用的配置：使用方在 oxlint 一侧增删规则时，ESLint 跟着变，不需要手动同步。

## 保留社区通用的规则名 {#prefix}

插件都用社区通用的前缀注册（`@typescript-eslint/`、`unicorn/`、`import/`、`react-hooks/`、`vue/`），不改成本包自己的名字：

- 报错里的规则名能直接搜到官方文档
- AI agent 对这些名字更熟悉
- 和 oxlint 的规则名能对应上，分工才能自动完成

`import/` 实际由 eslint-plugin-import-x 提供，但仍然注册成 `import/`，原因同上。

## 格式交给 Prettier {#prettier}

lint 中不含任何格式类规则（缩进、引号、分号、换行）。格式问题由 Prettier 自动修好就行，不应该出现在 lint 报错里，和真正的代码问题抢注意力。

## 配置本身也要测试 {#tested}

规则是两个工具、十几个插件拼起来的，很容易出现看不见的问题：一条规则被两个工具同时执行、分工后谁都没执行、升级 oxlint 后多出了一批规则。本包用测试守住这些，每类文件上每条规则由谁执行、级别和选项都有快照，任何变化都会出现在 diff 里。见 [编写与测试规则](./contributing#tests)。
