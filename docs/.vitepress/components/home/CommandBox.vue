<script setup lang="ts">
import { useCopy } from '../packages/copy'
import CopyIcon from '../packages/CopyIcon.vue'

const props = defineProps<{
  /** 要展示和复制的命令 */
  command: string
}>()

const { copied, failed, copy } = useCopy()
</script>

<template>
  <div class="command">
    <code class="text">{{ props.command }}</code>
    <button class="copy" type="button" @click="copy('command', props.command)">
      <CopyIcon :copied="copied === 'command'" :failed="failed === 'command'" />
    </button>
  </div>
</template>

<style scoped>
.command {
  display: inline-flex;
  flex: none;
  gap: 12px;
  align-items: center;
  max-width: 100%;
  height: 46px;
  padding: 0 6px 0 16px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg-soft);
}

/* 窄屏放不下整条命令时在框内横向滚动，不撑宽页面；复制按钮复制的是完整命令 */
.text {
  overflow-x: auto;
  min-width: 0;
  padding: 0;
  background: none;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  white-space: nowrap;
  color: var(--vp-c-text-1);
}

.copy {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  background: var(--vp-c-default-soft);
  transition: background-color 0.2s;
}

.copy:hover {
  background: var(--vp-c-default-3);
}
</style>
