<script setup lang="ts">
import { ref } from 'vue'

import { useCopy } from './copy'
import CopyIcon from './CopyIcon.vue'

defineProps<{
  /** 要写进 .npmrc 的内容 */
  npmrc: string
}>()

const dialog = ref<HTMLDialogElement>()
const { copied, failed, copy } = useCopy()

function open(): void {
  dialog.value?.showModal()
}

function close(): void {
  dialog.value?.close()
}

/** 点到弹窗外的遮罩时关闭 */
function onBackdrop(event: MouseEvent): void {
  if (event.target === dialog.value) close()
}
</script>

<template>
  <button type="button" class="trigger" @click="open">配置 registry</button>

  <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -- 点遮罩关闭只是鼠标的便捷操作，键盘用 Esc（<dialog> 原生支持）或「知道了」按钮关闭 -->
  <dialog ref="dialog" class="dialog" aria-labelledby="registry-setup-title" @click="onBackdrop">
    <div class="panel">
      <h2 id="registry-setup-title">配置 registry</h2>
      <p>在项目根目录的 <code>.npmrc</code> 中加入下面几行，每个项目只需要配置一次：</p>
      <div class="code">
        <pre>{{ npmrc }}</pre>
        <button type="button" class="copy" title="复制" @click="copy('npmrc', npmrc)">
          <CopyIcon :copied="copied === 'npmrc'" :failed="failed === 'npmrc'" />
        </button>
      </div>
      <p>
        然后把环境变量 <code>GITLAB_TOKEN</code> 设为有 <code>read_api</code> 权限的 GitLab
        token，就可以用 <code>pnpm add</code> 安装了。
      </p>
      <div class="actions">
        <button type="button" class="close" @click="close">知道了</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.trigger {
  color: var(--vp-c-brand-1);
  font-size: inherit;
}

.trigger:hover {
  text-decoration: underline;
}

.dialog {
  width: min(560px, calc(100vw - 32px));
  max-width: none;
  margin: auto;
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
  box-shadow: var(--vp-shadow-3);
}

.dialog::backdrop {
  background: rgba(0, 0, 0, 0.45);
}

.panel {
  padding: 24px;
}

/* 弹窗渲染在正文（.vp-doc）里，选择器要比默认主题的 .vp-doc h2 / p / code 更具体 */
.panel h2 {
  margin: 0;
  padding: 0;
  border: none;
  font-size: 18px;
  line-height: 1.4;
}

.panel p {
  margin: 12px 0 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.7;
}

.panel code {
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--vp-c-default-soft);
  font-size: 13px;
}

/* 弹窗本身是 bg-elv，用半透明的 default-soft 做命令块底色，深浅色下都能和弹窗区分开 */
.code {
  position: relative;
  margin-top: 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-default-soft);
}

.code pre {
  margin: 0;
  padding: 14px 48px 14px 16px;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}

.copy {
  display: flex;
  position: absolute;
  top: 8px;
  right: 8px;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  transition: background-color 0.2s;
}

.copy:hover {
  background: var(--vp-c-default-soft);
}

.copy:hover :deep(.copy-icon:not(.copied)) {
  color: var(--vp-c-text-1);
}

.actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.close {
  padding: 6px 16px;
  border-radius: 8px;
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-1);
  font-size: 14px;
}

.close:hover {
  background: var(--vp-c-default-2);
}

.trigger:focus-visible,
.copy:focus-visible,
.close:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
</style>
