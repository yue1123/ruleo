---
pageClass: rules-page
aside: false
outline: false
---

<script setup lang="ts">
import { data } from '../.vitepress/loaders/rules.data.ts'
import RulesPage from '../.vitepress/components/rule-explorer/RulesPage.vue'
</script>

# Lint 规则

下面是规则集中每一条生效的规则，以及它在各类文件上由谁执行（oxlint / ESLint）、级别和选项。点开一条规则查看详情。

标有「正反例」的规则（项目约定和有偏好选项的规则）展开后会对照展示不期望和期望的写法，悬停波浪线或报错可以对应查看。筛选「有正反例」可以只看这些规则，并直接展开例子。

页面上没有任何手写的规则列表：

- 规则列表在构建文档时直接从 `packages/eslint-config` 的规则配置计算，和规则快照使用同一个函数。新增、删除或修改规则后重新构建，页面就会同步；`pnpm verify` 中的 `rule-catalog.test.ts` 保证没有规则被漏掉。
- 正反例在构建时对 `packages/eslint-config/test/fixtures/examples/` 真实运行 oxlint + ESLint，页面展示的就是实际报错；同一批文件也由样例测试检查，规则一改，例子跟不上就会测试失败。

::: details 如何新增一个正反例

1. 在 `packages/eslint-config/test/fixtures/examples/<id>/` 下放两个文件：以 `bad` 开头的反例（用 `// expect: 规则名` 标记下一行的报错），以 `good` 开头的正例（必须零报错）。Vue 文件用 `BadXxx.vue` / `GoodXxx.vue`。
2. 在 `packages/eslint-config/test/rule-examples.ts` 的 `RULE_EXAMPLES` 中登记标题、分类和原因。
3. 运行 `pnpm verify`，再 `pnpm docs:dev` 查看效果。
   :::

<RulesPage :data="data" />
