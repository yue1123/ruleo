<script setup lang="ts">
import { ref, computed } from 'vue'

import type { SampleView } from './types'

const props = defineProps<{
  /** 反例还是正例，决定标题和配色 */
  kind: 'bad' | 'good'
  /** 高亮后的代码及其报错 */
  sample: SampleView
}>()

/** 当前高亮的报错（悬停代码或下方列表时设置） */
const active = ref<number | undefined>()

const errorLines = computed(() => {
  const lines = new Set<number>()
  for (const d of props.sample.diagnostics) {
    for (let line = d.line; line <= d.endLine; line += 1) lines.add(line)
  }
  return lines
})

function segmentTitle(indexes: number[]): string | undefined {
  if (indexes.length === 0) return undefined
  return indexes
    .map((index) => props.sample.diagnostics[index])
    .map((d) => (d ? `${d.rule}：${d.message}` : ''))
    .join('\n')
}
</script>

<template>
  <figure class="code-view" :class="[kind]">
    <figcaption class="code-head">
      <span class="verdict">{{ kind === 'bad' ? '✗ 不期望' : '✓ 期望' }}</span>
      <span class="file">{{ sample.file }}</span>
    </figcaption>

    <!-- 悬停代码时高亮对应的报错只是帮眼睛对位置：报错文字在 title 和下方列表里都有，键盘用户在列表里能拿到同样的信息 -->
    <!-- eslint-disable-next-line vuejs-accessibility/mouse-events-have-key-events, vuejs-accessibility/no-static-element-interactions -- 纯视觉的对位高亮，信息见上一行 -->
    <div class="code" @mouseleave="active = undefined">
      <div class="code-inner">
        <div
          v-for="(line, lineIndex) in sample.lines"
          :key="lineIndex"
          class="line"
          :class="[{ error: errorLines.has(lineIndex + 1) }]"
        >
          <span class="gutter">{{ lineIndex + 1 }}</span>
          <!-- eslint-disable-next-line vuejs-accessibility/mouse-events-have-key-events, vuejs-accessibility/no-static-element-interactions -- 同上，纯视觉的对位高亮 -->
          <span
            v-for="(segment, segmentIndex) in line"
            :key="segmentIndex"
            :class="{
              squiggle: segment.diagnostics.length > 0,
              active: active !== undefined && segment.diagnostics.includes(active),
            }"
            :style="segment.style"
            :title="segmentTitle(segment.diagnostics)"
            @mouseenter="segment.diagnostics.length > 0 && (active = segment.diagnostics[0])"
            >{{ segment.text }}</span
          >
        </div>
      </div>
    </div>

    <!-- 用 Tab 走到报错里的规则链接时，和悬停一样高亮对应的代码 -->
    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- 悬停只是高亮代码，键盘上由 focusin / focusout 做同样的事 -->
    <ul
      v-if="sample.diagnostics.length > 0"
      class="problems"
      @mouseleave="active = undefined"
      @focusout="active = undefined"
    >
      <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- 同上 -->
      <li
        v-for="(d, index) in sample.diagnostics"
        :key="index"
        :class="{ active: active === index }"
        @mouseenter="active = index"
        @focusin="active = index"
      >
        <span class="pos">{{ d.line }}:{{ d.column }}</span>
        <span class="message">{{ d.message }}</span>
        <span class="meta">
          <a v-if="d.url" :href="d.url" target="_blank" rel="noopener noreferrer" class="rule">{{
            d.rule
          }}</a>
          <code v-else class="rule">{{ d.rule }}</code>
          <span class="tool" :class="[d.tool]">{{
            d.tool === 'oxlint' ? 'oxlint' : 'ESLint'
          }}</span>
        </span>
      </li>
    </ul>
    <p v-else class="clean">oxlint 与 ESLint 均零报错</p>
  </figure>
</template>

<style scoped>
.code-view {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  background: var(--vp-code-block-bg);
}

.code-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 13px;
}

.verdict {
  font-weight: 600;
}

.bad .verdict {
  color: var(--vp-c-danger-1);
}

.good .verdict {
  color: var(--vp-c-success-1);
}

.file {
  margin-left: auto;
  color: var(--vp-c-text-3);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}

.code {
  flex: 1;
  white-space: pre;
  padding: 12px 0;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.7;
}

.code-inner {
  min-width: max-content;
}

.line {
  padding-right: 16px;
  min-height: 1.7em;
  border-left: 3px solid transparent;
}

.line.error {
  border-left-color: var(--vp-c-danger-1);
  background: var(--vp-c-danger-soft);
}

.gutter {
  display: inline-block;
  width: 3.2em;
  padding-right: 1.2em;
  text-align: right;
  color: var(--vp-c-text-3);
  user-select: none;
}

.code span[style] {
  color: var(--shiki-light);
}

.dark .code span[style] {
  color: var(--shiki-dark);
}

.squiggle {
  text-decoration: underline wavy var(--vp-c-danger-1);
  text-decoration-skip-ink: none;
  text-underline-offset: 3px;
  cursor: help;
}

.squiggle.active {
  background: color-mix(in srgb, var(--vp-c-danger-1) 22%, transparent);
  border-radius: 2px;
}

.problems {
  margin: 0;
  padding: 6px 0;
  list-style: none;
  border-top: 1px solid var(--vp-c-divider);
  font-size: 13px;
}

.problems li {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 10px;
  margin: 0;
  padding: 6px 14px;
  cursor: default;
}

.problems li.active {
  background: var(--vp-c-danger-soft);
}

.pos {
  color: var(--vp-c-text-3);
  font-family: var(--vp-font-family-mono);
}

.message {
  color: var(--vp-c-text-1);
  overflow-wrap: anywhere;
}

.meta {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rule {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}

.tool {
  padding: 0 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
}

.tool.oxlint {
  color: var(--vp-c-indigo-1);
  background: var(--vp-c-indigo-soft);
}

.tool.eslint {
  color: var(--vp-c-purple-1);
  background: var(--vp-c-purple-soft);
}

.clean {
  margin: 0;
  padding: 10px 14px;
  border-top: 1px solid var(--vp-c-divider);
  color: var(--vp-c-success-1);
  font-size: 13px;
}
</style>
