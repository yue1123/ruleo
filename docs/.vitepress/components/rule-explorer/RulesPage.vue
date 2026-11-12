<script setup lang="ts">
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'

import type { RulesData } from './types'

import RuleCatalog from './RuleCatalog.vue'
import { readHash, ruleAnchor, isRuleAnchor } from './anchors'

const props = defineProps<{
  /** 构建时由 rules.data.ts 生成的规则数据 */
  data: RulesData
}>()

const focus = ref<string | undefined>()

/** 锚点对应的规则：#rule-<规则名>，或旧链接 #<例子 id>（定位到例子的第一条规则） */
function ruleFromAnchor(anchor: string): string | undefined {
  if (isRuleAnchor(anchor)) {
    return props.data.rules.find((rule) => ruleAnchor(rule.name) === anchor)?.name
  }
  return props.data.rules.find((rule) => rule.examples.includes(anchor))?.name
}

async function syncWithHash(): Promise<void> {
  const rule = ruleFromAnchor(readHash())
  if (!rule) return
  // 先清空再设置，保证同一条规则重复点击也会触发
  focus.value = undefined
  await nextTick()
  focus.value = rule
}

onMounted(() => {
  void syncWithHash()
  addEventListener('hashchange', syncWithHash)
})

onBeforeUnmount(() => {
  removeEventListener('hashchange', syncWithHash)
})
</script>

<template>
  <RuleCatalog :kinds="data.kinds" :rules="data.rules" :examples="data.examples" :focus="focus" />
</template>

<style>
/* 正反例需要并排展示，放宽本页正文宽度（页面 frontmatter 设置了 pageClass: rules-page；
   多一个 .Layout 是为了压过 VitePress 的同等优先级规则） */
@media (min-width: 960px) {
  .Layout.rules-page .VPDoc:not(.has-sidebar) .container,
  .Layout.rules-page .VPDoc:not(.has-sidebar) .content,
  .Layout.rules-page .VPDoc .content-container {
    max-width: 1104px;
  }
}
</style>
